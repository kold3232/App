import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { Agreement, ChatBlock, ChatMessageSender, ServiceRequest } from '../types';
import { useIsDesktop } from '../lib/layout';
import { colors, radius, shadow, spacing } from '../theme';
import { notify } from '../utils/alert';
import { useOpenState } from '../utils/openingHours';
import { blockedMessageFor } from '../utils/contactFilter';
import { MIN_CARD_PAYMENT, formatMoney, maxDeposit, tooSmallToCharge } from '../utils/money';
import { AcceptQuote } from './AcceptQuote';
import { BusinessDetailsForm } from './BusinessDetailsForm';
import { ChatSafety } from './ChatSafety';
import { ChatPhoto } from './ChatPhoto';
import { ClosedNote } from './ClosedNote';
import { JobPaymentBar } from './JobPaymentBar';
import { Button } from './ui';

export function ChatModal({
  visible,
  onClose,
  request,
  perspective,
  readOnly = false,
}: {
  visible: boolean;
  onClose: () => void;
  request: ServiceRequest;
  perspective: ChatMessageSender;
  readOnly?: boolean;
}) {
  const isDesktop = useIsDesktop();
  const {
    messages,
    sendMessage,
    sendQuote,
    sendImageMessage,
    fetchAgreements,
    businessLegal,
    paymentAccount,
    refreshMessages,
    refreshRequests,
    subscribeToThread,
    subscribeToRequest,
    chatThreads,
    markChatRead,
    fetchChatBlock,
    businessListings,
  } = useApp();
  const openState = useOpenState(businessListings.find((b) => b.id === request.companyId)?.openingHours);
  const [text, setText] = useState('');
  const [showQuoteForm, setShowQuoteForm] = useState(false);
  const [quoteAmount, setQuoteAmount] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [extraWork, setExtraWork] = useState('');
  // What fills the window instead of the conversation, if anything.
  const [page, setPage] = useState<{ kind: 'accept'; quoteId: string } | { kind: 'agreed'; agreement: Agreement } | { kind: 'details' } | { kind: 'safety' } | null>(null);
  const [block, setBlock] = useState<ChatBlock>(null);
  const [agreements, setAgreements] = useState<Agreement[]>([]);
  const [sendingImage, setSendingImage] = useState(false);
  const [savingQuote, setSavingQuote] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (visible) {
      refreshMessages(request.id);
      refreshRequests();
    }
  }, [visible, request.id, refreshMessages, refreshRequests]);

  const refreshBlock = useCallback(() => {
    if (!readOnly) void fetchChatBlock(request.id).then(setBlock);
  }, [readOnly, request.id, fetchChatBlock]);
  useEffect(() => {
    if (visible) refreshBlock();
  }, [visible, refreshBlock]);

  // Live while the thread is open, and torn down when it closes so a device
  // isn't holding a socket open for a conversation nobody is looking at.
  useEffect(() => {
    if (!visible) return;
    const stopMessages = subscribeToThread(request.id, () => refreshMessages(request.id));
    const stopRequest = subscribeToRequest(request.id, () => refreshRequests());
    return () => {
      stopMessages();
      stopRequest();
    };
  }, [visible, request.id, subscribeToThread, subscribeToRequest, refreshMessages, refreshRequests]);

  const thread = useMemo(
    () =>
      messages
        .filter((m) => m.requestId === request.id)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [messages, request.id]
  );

  // Opening the chat (and every new message while it is open) counts as read.
  useEffect(() => {
    if (visible && !readOnly) markChatRead(request.id);
  }, [visible, readOnly, request.id, thread.length, markChatRead]);

  // "Seen" under my last message once the other side has opened the chat since.
  const otherLastReadAt = chatThreads.find((t) => t.requestId === request.id)?.otherLastReadAt;
  const myLast = [...thread].reverse().find((m) => m.sender === perspective);
  const seenId =
    myLast && otherLastReadAt && new Date(otherLastReadAt) >= new Date(myLast.createdAt) ? myLast.id : null;

  // Only while the customer is the one waiting for an answer.
  const waiting = request.status === 'pending' || request.status === 'accepted';
  const closed =
    perspective === 'customer' && !readOnly && !block && waiting && openState?.open === false && thread[thread.length - 1]?.sender === 'customer'
      ? openState
      : null;

  const latestQuote = useMemo(() => [...thread].reverse().find((m) => m.kind === 'quote'), [thread]);

  async function handleSend() {
    const body = text.trim();
    if (!body) return;
    // The database rejects these outright; catching it here turns what would
    // be a failed insert into an explanation of why.
    const blocked = blockedMessageFor(body);
    if (blocked) {
      notify('Keep it in the app', blocked);
      return;
    }
    setText('');
    const { error } = await sendMessage(request.id, perspective, body);
    if (error) {
      // Put it back, ahead of anything typed in the meantime.
      setText((typedSince) => (typedSince ? `${body}\n${typedSince}` : body));
      notify('Message not sent', error);
      // It may be because the other side has just blocked this one.
      refreshBlock();
    }
  }

  // A copy exists for every quote accepted since the accept page came in.
  useEffect(() => {
    if (!visible || !request.quoteAccepted) return;
    let current = true;
    fetchAgreements(request.id).then((found) => {
      if (current) setAgreements(found);
    });
    return () => {
      current = false;
    };
  }, [visible, request.id, request.quoteAccepted, request.quotedAmount, fetchAgreements]);

  const parseAmount = (typed: string) => parseFloat(typed.replace(/[£,\s]/g, ''));
  // Extra work on a job already agreed has no deposit, and one could not be
  // paid to a business that cannot take cards yet.
  const depositLimit = request.quoteAccepted || !paymentAccount.chargesEnabled ? 0 : maxDeposit(parseAmount(quoteAmount) || 0);

  function handleStartQuote() {
    if (businessLegal === null) setPage({ kind: 'details' });
    else setShowQuoteForm(true);
  }

  async function handleSendQuote() {
    const value = parseAmount(quoteAmount);
    if (!value || value <= 0) {
      notify('Enter an amount', 'Please enter a quote amount to send.');
      return;
    }
    // Caught here rather than when the customer tries to pay it, which is too
    // late to be anybody's fault but ours.
    if (value < MIN_CARD_PAYMENT) {
      notify('Too small to charge', tooSmallToCharge('a quote'));
      return;
    }
    const deposit = depositLimit > 0 && depositAmount.trim() ? parseAmount(depositAmount) : 0;
    if (Number.isNaN(deposit) || deposit < 0) {
      notify('Check the deposit', 'Enter an amount, or leave it empty for no deposit.');
      return;
    }
    if (deposit > depositLimit) {
      notify('Too much for a deposit', `You can ask for up to 25% of the quote, so ${formatMoney(depositLimit)} on this one.`);
      return;
    }
    if (deposit > 0 && deposit < MIN_CARD_PAYMENT) {
      notify('Too small to charge', tooSmallToCharge('a deposit'));
      return;
    }
    if (request.quoteAccepted && extraWork.trim().length < 3) {
      notify('Say what it is', 'Describe the extra work, so the customer knows what they are agreeing to.');
      return;
    }
    const blocked = request.quoteAccepted ? blockedMessageFor(extraWork) : null;
    if (blocked) {
      notify('Keep it in the app', blocked);
      return;
    }
    setSavingQuote(true);
    const { error } = await sendQuote(
      request.id,
      value,
      request.quoteAccepted ? { extraWork: extraWork.trim() } : { deposit: deposit || undefined }
    );
    setSavingQuote(false);
    if (error) {
      notify('Quote not sent', error);
      refreshBlock();
      return;
    }
    setQuoteAmount('');
    setDepositAmount('');
    setExtraWork('');
    setShowQuoteForm(false);
  }

  async function handlePickImage() {
    if (Platform.OS !== 'web') {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        notify('Photo access needed', 'Please allow photo library access to attach a picture.');
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.6,
    });
    if (!result.canceled && result.assets?.[0]?.uri) {
      // Uploading a photo takes a moment, and without this the tap looked
      // like it had done nothing at all.
      setSendingImage(true);
      const { error } = await sendImageMessage(request.id, perspective, result.assets[0].uri);
      setSendingImage(false);
      if (error) {
        notify('Photo not sent', error);
        refreshBlock();
      }
    }
  }

  const closePage = useCallback(() => setPage(null), []);

  const customerLabel = request.contact?.name ?? request.customerName;
  const otherPartyName = readOnly
    ? `${customerLabel} · ${request.companyName}`
    : perspective === 'customer'
    ? request.companyName
    : customerLabel;

  // The business is looking at a masked request. Nothing stops it asking for a
  // phone number in here, but say plainly what the deal is on both sides.
  const showMaskNotice = !readOnly && request.type === 'quote' && !request.quoteAccepted;

  return (
    <Modal
      visible={visible}
      animationType={isDesktop ? 'fade' : 'slide'}
      transparent={isDesktop}
      onRequestClose={onClose}
    >
      {/* On a computer the chat is a window over the page, which blurs behind
          it, instead of a full-screen sheet stretched across the monitor. */}
      <View style={isDesktop ? styles.desktopBackdrop : { flex: 1 }}>
      {isDesktop && <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close chat" />}
      <SafeAreaView style={isDesktop ? styles.desktopWindow : styles.container}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>
              {page?.kind === 'accept' ? 'Accept this quote' : page?.kind === 'agreed' ? 'What was agreed' : page?.kind === 'details' ? 'Your business details' : page?.kind === 'safety' ? 'Report or block' : otherPartyName}
            </Text>
            <Text style={styles.subtitle}>
              Case #{request.caseNumber} · {request.categoryName}
            </Text>
            {readOnly && <Text style={styles.readOnlyBadge}>Admin view — read only</Text>}
          </View>
          {!readOnly && !page && (
            <Pressable
              onPress={() => setPage({ kind: 'safety' })}
              hitSlop={6}
              style={[styles.closeButton, { marginRight: spacing.sm }]}
              accessibilityRole="button"
              accessibilityLabel="Report or block"
            >
              <Ionicons name="ellipsis-horizontal" size={20} color={colors.text} />
            </Pressable>
          )}
          <Pressable onPress={onClose} hitSlop={6} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close chat">
            <Ionicons name="close" size={22} color={colors.text} />
          </Pressable>
        </View>

        {page?.kind === 'accept' && <AcceptQuote request={request} quoteId={page.quoteId} onClose={closePage} />}
        {page?.kind === 'agreed' && (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.agreed}>
            <Text style={styles.agreedWhen}>Accepted {new Date(page.agreement.acceptedAt).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })}</Text>
            <Text style={styles.agreedText} selectable>{page.agreement.wording}</Text>
            <Button title="Back to the chat" variant="secondary" onPress={closePage} />
          </ScrollView>
        )}
        {page?.kind === 'details' && (
          <BusinessDetailsForm
            onSaved={() => {
              setPage(null);
              setShowQuoteForm(true);
            }}
            onCancel={closePage}
          />
        )}

        {page?.kind === 'safety' && (
          <ChatSafety request={request} perspective={perspective} block={block} onBlockChange={refreshBlock} onClose={closePage} />
        )}

        {!page && showMaskNotice && (
          <View style={styles.maskNotice}>
            <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
            <Text style={styles.maskNoticeText}>
              {perspective === 'business'
                ? `Area: ${request.area || 'not given'}. Full contact details unlock when the customer accepts your quote.`
                : 'Keep the job in the app — your phone number and address stay private until you accept a quote, and only jobs booked here are covered by RockServ.'}
            </Text>
          </View>
        )}

        {!page && (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            ref={scrollRef}
            style={styles.thread}
            contentContainerStyle={styles.threadContent}
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          >
            {thread.length === 0 && (
              <Text style={styles.emptyText}>No messages yet. Say hello and discuss the job.</Text>
            )}
            {thread.map((m) => {
              const isMine = m.sender === perspective;
              const senderLabel = m.sender === 'customer' ? 'Customer' : 'Business';
              if (m.kind === 'quote') {
                const agreement = agreements.find((a) => a.quoteId === m.id);
                // Quotes accepted before copies were kept only match by price.
                const isAccepted =
                  !!agreement || (agreements.length === 0 && request.quoteAccepted && request.quotedAmount === m.amount);
                const isLatest = latestQuote?.id === m.id;
                return (
                  <View key={m.id} style={isMine ? styles.bubbleWrapMine : styles.bubbleWrapTheirs}>
                    {readOnly && <Text style={styles.senderLabel}>{senderLabel}</Text>}
                    <View style={[styles.quoteCard, isMine ? styles.bubbleMine : styles.bubbleTheirs]}>
                      <Text style={[styles.quoteLabel, isMine && styles.quoteLabelMine]}>{m.extra ? 'Extra work' : 'Quote'}</Text>
                      <Text style={[styles.quoteAmount, isMine && styles.quoteAmountMine]}>
                        £{m.amount?.toFixed(2)}
                      </Text>
                      {m.extra && m.text ? <Text style={[styles.bubbleText, isMine && styles.bubbleTextMine]}>{m.text}</Text> : null}
                      {m.depositAmount ? (
                        <Text style={[styles.quoteDeposit, isMine && styles.quoteLabelMine]}>
                          {formatMoney(m.depositAmount)} deposit, then {formatMoney((m.amount ?? 0) - m.depositAmount)} when it's done
                        </Text>
                      ) : null}
                      {isAccepted ? (
                        <View style={styles.acceptedPill}>
                          <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                          <Text style={styles.acceptedText}>Accepted</Text>
                          {agreement && (
                            <Pressable onPress={() => setPage({ kind: 'agreed', agreement })} hitSlop={8}>
                              <Text style={[styles.agreedLink, isMine && { color: colors.textInverse }]}>See what was agreed</Text>
                            </Pressable>
                          )}
                        </View>
                      ) : !readOnly && !block && perspective === 'customer' && isLatest && !!m.extra === !!request.quoteAccepted && (request.status === 'pending' || request.status === 'accepted') ? (
                        <View style={{ marginTop: spacing.sm }}>
                          <Button title="Read and accept" onPress={() => setPage({ kind: 'accept', quoteId: m.id })} />
                        </View>
                      ) : null}
                    </View>
                  </View>
                );
              }
              if (m.kind === 'image') {
                return (
                  <View key={m.id} style={isMine ? styles.bubbleWrapMine : styles.bubbleWrapTheirs}>
                    {readOnly && <Text style={styles.senderLabel}>{senderLabel}</Text>}
                    <View style={[styles.imageBubble, isMine ? styles.bubbleMine : styles.bubbleTheirs]}>
                      <ChatPhoto stored={m.imageUri} />
                    </View>
                  </View>
                );
              }
              return (
                <View key={m.id} style={isMine ? styles.bubbleWrapMine : styles.bubbleWrapTheirs}>
                  {readOnly && <Text style={styles.senderLabel}>{senderLabel}</Text>}
                  <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleTheirs]}>
                    <Text style={[styles.bubbleText, isMine && styles.bubbleTextMine]}>{m.text}</Text>
                  </View>
                  {m.id === seenId && <Text style={styles.seen}>Seen</Text>}
                </View>
              );
            })}
          </ScrollView>

          {!readOnly && !block && perspective === 'business' && (request.status === 'pending' || request.status === 'accepted') &&
            (showQuoteForm ? (
              <View style={styles.quoteForm}>
                {request.quoteAccepted && (
                  <>
                    <Text style={styles.quoteFormHint}>
                      This adds to the {formatMoney(request.quotedAmount ?? 0)} already agreed, once they accept it.
                    </Text>
                    <TextInput
                      style={[styles.quoteInput, { marginBottom: spacing.sm }]}
                      value={extraWork}
                      onChangeText={setExtraWork}
                      placeholder="What's the extra work?"
                      placeholderTextColor={colors.textFaint}
                      selectionColor={colors.primary}
                      maxLength={200}
                    />
                  </>
                )}
                <TextInput
                  style={styles.quoteInput}
                  value={quoteAmount}
                  onChangeText={setQuoteAmount}
                  placeholder={request.quoteAccepted ? 'Price of the extra work (£)' : 'Quote amount (£)'}
                  placeholderTextColor={colors.textFaint}
                  selectionColor={colors.primary}
                  keyboardType="decimal-pad"
                />
                {depositLimit > 0 && (
                  <TextInput
                    style={[styles.quoteInput, { marginTop: spacing.sm }]}
                    value={depositAmount}
                    onChangeText={setDepositAmount}
                    placeholder={`Deposit, up to ${formatMoney(depositLimit)} (optional)`}
                    placeholderTextColor={colors.textFaint}
                    selectionColor={colors.primary}
                    keyboardType="decimal-pad"
                  />
                )}
                <View style={styles.quoteFormActions}>
                  <View style={{ flex: 1 }}>
                    <Button title="Send quote" onPress={handleSendQuote} disabled={savingQuote} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button title="Cancel" variant="secondary" onPress={() => setShowQuoteForm(false)} />
                  </View>
                </View>
              </View>
            ) : (
              <Pressable style={styles.quoteToggle} onPress={handleStartQuote}>
                <Ionicons name="pricetag-outline" size={16} color={colors.primary} />
                <Text style={styles.quoteToggleText}>{request.quoteAccepted ? 'Quote for extra work' : 'Send a quote'}</Text>
              </Pressable>
            ))}

          {closed && (
            <ClosedNote
              title={thread.some((m) => m.sender !== 'customer') ? `${request.companyName} is closed now.` : `Request sent. ${request.companyName} is closed now.`}
              style={{ margin: spacing.md, marginTop: 0 }}
            >
              {closed.next ? `They open ${closed.next}, so don't expect a reply before then.` : 'A reply may take a while.'}
            </ClosedNote>
          )}

          <JobPaymentBar request={request} perspective={perspective} readOnly={readOnly} />

          {!readOnly && block && (
            <View style={styles.blockedRow}>
              <Text style={styles.blockedText}>
                {block === 'me'
                  ? `You blocked ${otherPartyName}. Neither of you can send messages.`
                  : 'Messages are turned off in this chat. If you need help with a job, email support@rockserv.gi.'}
              </Text>
              {block === 'me' && (
                <Pressable onPress={() => setPage({ kind: 'safety' })} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.agreedLink}>Unblock</Text>
                </Pressable>
              )}
            </View>
          )}
          {!readOnly && !block && (
            <View style={styles.inputRow}>
              <Pressable style={styles.attachButton} onPress={handlePickImage} disabled={sendingImage}>
                {sendingImage ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Ionicons name="image-outline" size={20} color={colors.primary} />
                )}
              </Pressable>
              <TextInput
                style={styles.textInput}
                value={text}
                onChangeText={setText}
                placeholder="Type a message..."
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.primary}
                multiline
              />
              <Pressable style={styles.sendButton} onPress={handleSend} disabled={!text.trim()}>
                <Ionicons name="send" size={18} color={colors.textInverse} />
              </Pressable>
            </View>
          )}
        </KeyboardAvoidingView>
        )}
      </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  desktopBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11, 23, 48, 0.35)',
    // react-native-web passes this through to CSS.
    backdropFilter: 'blur(6px)',
  } as any,
  // A fixed-height window. No flex here: flex-basis would override the
  // height and squash the window to nothing (the empty blur Kylan saw).
  desktopWindow: {
    backgroundColor: colors.surfaceAlt,
    width: '100%',
    maxWidth: 720,
    height: '86%',
    borderRadius: radius.xl,
    overflow: 'hidden',
    ...shadow.raised,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 17, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  readOnlyBadge: { fontSize: 11, fontWeight: '700', color: colors.primary, marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.4 },
  bubbleWrapMine: { alignItems: 'flex-end' },
  bubbleWrapTheirs: { alignItems: 'flex-start' },
  senderLabel: { fontSize: 10.5, fontWeight: '700', color: colors.textMuted, marginBottom: 3, textTransform: 'uppercase', letterSpacing: 0.4 },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thread: { flex: 1 },
  threadContent: { padding: spacing.lg, gap: spacing.sm },
  emptyText: { fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: spacing.xl },
  bubble: { maxWidth: '80%', borderRadius: radius.md, paddingVertical: 9, paddingHorizontal: 13, marginBottom: 4 },
  bubbleMine: { backgroundColor: colors.primary, alignSelf: 'flex-end' },
  bubbleTheirs: { backgroundColor: colors.surface, alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border },
  bubbleText: { fontSize: 14, color: colors.text, lineHeight: 19 },
  bubbleTextMine: { color: colors.textInverse },
  seen: { fontSize: 11, color: colors.textMuted, marginTop: 2, marginRight: 4, alignSelf: 'flex-end' },
  imageBubble: { maxWidth: '70%', borderRadius: radius.md, padding: 4, marginBottom: 4 },
  quoteCard: { maxWidth: '80%', borderRadius: radius.md, padding: spacing.md, marginBottom: 4, borderWidth: 1, borderColor: colors.border },
  quoteLabel: { fontSize: 10.5, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  // Own-side bubbles are navy, so the default near-black text made the amount
  // unreadable for whoever sent the quote — always the business.
  quoteAmount: { fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 2 },
  quoteAmountMine: { color: colors.textInverse },
  quoteLabelMine: { color: 'rgba(255,255,255,0.7)' },
  maskNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  maskNoticeText: { flex: 1, fontSize: 11.5, color: colors.textMuted, lineHeight: 16 },
  quoteDeposit: { fontSize: 12.5, color: colors.textMuted, marginTop: 4 },
  agreed: { padding: spacing.lg, gap: spacing.md },
  agreedWhen: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  agreedText: { fontSize: 14, lineHeight: 21, color: colors.text },
  agreedLink: { fontSize: 12.5, fontWeight: '700', color: colors.primary, textDecorationLine: 'underline', marginLeft: 6 },
  acceptedPill: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.sm },
  acceptedText: { fontSize: 12.5, fontWeight: '700', color: colors.success },
  quoteToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  quoteToggleText: { fontSize: 12.5, fontWeight: '700', color: colors.primary },
  quoteForm: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  quoteInput: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.sm,
    fontSize: 14,
    color: colors.text,
  },
  quoteFormHint: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, marginBottom: spacing.sm },
  quoteFormActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  blockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  blockedText: { flex: 1, fontSize: 13, lineHeight: 19, color: colors.textMuted },
  attachButton: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textInput: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
    maxHeight: 100,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
