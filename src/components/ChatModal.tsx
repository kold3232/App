import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import { ChatMessage, ChatMessageSender, JobPayment, ServiceRequest } from '../types';
import { colors, radius, spacing } from '../theme';
import { notify } from '../utils/alert';
import { blockedMessageFor } from '../utils/contactFilter';
import { MIN_CARD_PAYMENT, formatMoney, tooSmallToCharge } from '../utils/money';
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
  const {
    messages,
    sendMessage,
    sendQuote,
    sendImageMessage,
    payForJob,
    fetchJobPayments,
    refreshMessages,
    refreshRequests,
    subscribeToThread,
    subscribeToRequest,
  } = useApp();
  const [text, setText] = useState('');
  const [showQuoteForm, setShowQuoteForm] = useState(false);
  const [quoteAmount, setQuoteAmount] = useState('');
  const [sendingImage, setSendingImage] = useState(false);
  const [savingQuote, setSavingQuote] = useState(false);
  // Quotes the card sheet said yes to. They are accepted once Stripe tells the
  // server, which takes a moment, and must not be paid for twice meanwhile.
  const [confirming, setConfirming] = useState<string[]>([]);
  const [payments, setPayments] = useState<JobPayment[]>([]);
  const scrollRef = useRef<ScrollView>(null);

  // paidAmount changes when a payment lands or goes back, so this follows it.
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void fetchJobPayments(request.id).then((found) => {
      if (!cancelled) setPayments(found);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, request.id, request.paidAmount, request.quoteAccepted, fetchJobPayments]);

  // The live connection normally brings the news. This is for when it does not.
  useEffect(() => {
    if (confirming.length === 0) return;
    const timers = [3000, 8000, 20000].map((ms) => setTimeout(() => void refreshRequests(), ms));
    return () => timers.forEach(clearTimeout);
  }, [confirming, refreshRequests]);

  useEffect(() => {
    if (visible) {
      refreshMessages(request.id);
      refreshRequests();
    }
  }, [visible, request.id, refreshMessages, refreshRequests]);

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
    }
  }

  async function handleSendQuote() {
    const value = parseFloat(quoteAmount);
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
    setSavingQuote(true);
    const { error } = await sendQuote(request.id, value);
    setSavingQuote(false);
    if (error) {
      notify('Quote not sent', error);
      return;
    }
    setQuoteAmount('');
    setShowQuoteForm(false);
  }

  async function handleAcceptQuote(quoteId: string) {
    setSavingQuote(true);
    const { error, cancelled } = await payForJob(request.id, { quoteId });
    setSavingQuote(false);
    if (cancelled) return;
    if (error) {
      notify('Quote not accepted', error);
      return;
    }
    setConfirming((prev) => [...prev, quoteId]);
  }

  // Older jobs have no payment against the quote, only the amount agreed.
  function isAccepted(quote: ChatMessage): boolean {
    if (payments.some((p) => p.quoteId === quote.id && p.status === 'paid')) return true;
    return !!request.quoteAccepted && request.paidAmount == null && request.quotedAmount === quote.amount;
  }

  // Once a job is paid for, only a quote sent afterwards is for extra work.
  // Anything from before was replaced by the one they paid.
  const isExtra = (quote: ChatMessage) =>
    request.paidAmount != null &&
    !!request.quoteAcceptedAt &&
    new Date(quote.createdAt).getTime() > new Date(request.quoteAcceptedAt).getTime();

  const isOpen = request.status === 'pending' || request.status === 'accepted';
  const canAccept = (quote: ChatMessage) =>
    !readOnly &&
    perspective === 'customer' &&
    isOpen &&
    latestQuote?.id === quote.id &&
    !isAccepted(quote) &&
    (!request.quoteAccepted || isExtra(quote));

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
      if (error) notify('Photo not sent', error);
    }
  }

  const customerLabel = request.contact?.name ?? request.customerName;
  const otherPartyName = readOnly
    ? `${customerLabel} · ${request.companyName}`
    : perspective === 'customer'
    ? request.companyName
    : customerLabel;

  // The business is looking at a masked request. Nothing stops it asking for a
  // phone number in here, but say plainly what the deal is on both sides.
  const showMaskNotice = !readOnly && request.type === 'quote' && !request.quoteAccepted && isOpen;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{otherPartyName}</Text>
            <Text style={styles.subtitle}>
              Case #{request.caseNumber} · {request.categoryName}
            </Text>
            {readOnly && <Text style={styles.readOnlyBadge}>Admin view — read only</Text>}
          </View>
          <Pressable onPress={onClose} hitSlop={12} style={styles.closeButton}>
            <Ionicons name="close" size={22} color={colors.text} />
          </Pressable>
        </View>

        {showMaskNotice && (
          <View style={styles.maskNotice}>
            <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
            <Text style={styles.maskNoticeText}>
              {perspective === 'business'
                ? `Area: ${request.area || 'not given'}. Full contact details unlock when the customer accepts your quote and pays.`
                : 'Keep the job in the app — your phone number and address stay private until you accept a quote and pay, and only jobs booked here are covered by RockServ.'}
            </Text>
          </View>
        )}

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
                return (
                  <View key={m.id} style={isMine ? styles.bubbleWrapMine : styles.bubbleWrapTheirs}>
                    {readOnly && <Text style={styles.senderLabel}>{senderLabel}</Text>}
                    <View style={[styles.quoteCard, isMine ? styles.bubbleMine : styles.bubbleTheirs]}>
                      <Text style={[styles.quoteLabel, isMine && styles.quoteLabelMine]}>
                        {isExtra(m) || payments.some((p) => p.quoteId === m.id && p.kind === 'extra') ? 'Extra work' : 'Quote'}
                      </Text>
                      <Text style={[styles.quoteAmount, isMine && styles.quoteAmountMine]}>
                        £{m.amount?.toFixed(2)}
                      </Text>
                      {isAccepted(m) ? (
                        <View style={styles.acceptedPill}>
                          <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                          <Text style={styles.acceptedText}>
                            {request.paidAmount != null ? 'Accepted and paid' : 'Accepted'}
                          </Text>
                        </View>
                      ) : canAccept(m) && confirming.includes(m.id) ? (
                        <Text style={styles.quoteNote}>Payment sent. Confirming it now, this can take a minute.</Text>
                      ) : canAccept(m) ? (
                        <View style={{ marginTop: spacing.sm }}>
                          <Button
                            title={`Accept and pay ${formatMoney(m.amount ?? 0)}`}
                            onPress={() => handleAcceptQuote(m.id)}
                            loading={savingQuote}
                            disabled={savingQuote}
                          />
                          <Text style={styles.quoteNote}>
                            You pay the full price now, by card. If {request.companyName} cancels, you get it all back.
                          </Text>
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
                      <Image source={{ uri: m.imageUri }} style={styles.chatImage} resizeMode="cover" />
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
                </View>
              );
            })}
          </ScrollView>

          {!readOnly && perspective === 'business' && isOpen && (!request.quoteAccepted || request.paidAmount != null) &&
            (showQuoteForm ? (
              <View style={styles.quoteForm}>
                <TextInput
                  style={styles.quoteInput}
                  value={quoteAmount}
                  onChangeText={setQuoteAmount}
                  placeholder={request.paidAmount != null ? 'Price of the extra work only (£)' : 'Full price of the job (£)'}
                  placeholderTextColor={colors.textFaint}
                  selectionColor={colors.primary}
                  keyboardType="decimal-pad"
                />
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
              <Pressable style={styles.quoteToggle} onPress={() => setShowQuoteForm(true)}>
                <Ionicons name="pricetag-outline" size={16} color={colors.primary} />
                <Text style={styles.quoteToggleText}>
                  {request.paidAmount != null ? 'Quote for extra work' : 'Send a quote'}
                </Text>
              </Pressable>
            ))}

          <JobPaymentBar request={request} perspective={perspective} readOnly={readOnly} />

          {!readOnly && (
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
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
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
  imageBubble: { maxWidth: '70%', borderRadius: radius.md, padding: 4, marginBottom: 4 },
  chatImage: { width: 200, height: 200, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  quoteCard: { maxWidth: '80%', borderRadius: radius.md, padding: spacing.md, marginBottom: 4, borderWidth: 1, borderColor: colors.border },
  quoteLabel: { fontSize: 10.5, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  // Own-side bubbles are navy, so the default near-black text made the amount
  // unreadable for whoever sent the quote — always the business.
  quoteAmount: { fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 2 },
  quoteAmountMine: { color: colors.textInverse },
  quoteLabelMine: { color: 'rgba(255,255,255,0.7)' },
  quoteNote: { fontSize: 11.5, color: colors.textMuted, lineHeight: 16, marginTop: spacing.sm },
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
