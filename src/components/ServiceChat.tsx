import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { GIBRALTAR_AREAS } from '../data/areas';
import { useIsDesktop } from '../lib/layout';
import { colors, radius, shadow, spacing } from '../theme';
import { pounds } from '../utils/servicePrice';
import { Company, ServiceLine } from '../types';
import { notify } from '../utils/alert';
import { blockedMessageFor } from '../utils/contactFilter';
import { useOpenState } from '../utils/openingHours';
import { ClosedNote } from './ClosedNote';
import { SignUpSheet } from './SignUpSheet';
import { Select } from './ui';

/**
 * A chat with a business that has not started yet, with the first message
 * already typed. Nothing is saved or sent until the customer presses send;
 * that creates an ordinary quote request, and the normal chat takes over.
 */
export function ServiceChat({
  company,
  service,
  onClose,
  onSent,
}: {
  company: Company;
  service: ServiceLine;
  onClose: () => void;
  onSent: (requestId: string) => void;
}) {
  const isDesktop = useIsDesktop();
  const state = useOpenState(company.openingHours);
  const { addRequest, categories, customerProfile } = useApp();
  const [text, setText] = useState(`Hi, I'd like a quote for: ${service.name}. Are you available?`);
  const [area, setArea] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [showSignUp, setShowSignUp] = useState(false);

  // A guest who has just made an account carries on where they were.
  useEffect(() => {
    if (showSignUp && customerProfile) {
      setShowSignUp(false);
      send();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSignUp, customerProfile]);

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    const blocked = blockedMessageFor(body);
    if (blocked) {
      notify('Keep it in the app', blocked);
      return;
    }
    if (!customerProfile) {
      setShowSignUp(true);
      return;
    }
    setSending(true);
    const { id, error } = await addRequest({
      companyId: company.id,
      companyName: company.name,
      categoryName: categories.find((c) => c.id === company.categoryIds[0])?.name ?? '',
      type: 'quote',
      area: area ?? '',
      isBusinessCustomer: false,
      jobDetails: body,
      preferredDate: '',
      scheduledSlot: '',
      status: 'pending',
      contact: { name: customerProfile.name, phone: customerProfile.phone, address: customerProfile.address },
    });
    setSending(false);
    if (!id) {
      notify('Message not sent', error ?? 'Something went wrong. Please try again.');
      return;
    }
    onSent(id);
  }

  return (
    <Modal visible animationType={isDesktop ? 'fade' : 'slide'} transparent={isDesktop} onRequestClose={onClose}>
      <View style={isDesktop ? styles.backdrop : { flex: 1 }}>
        {isDesktop && <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close chat" />}
        <SafeAreaView style={isDesktop ? styles.window : styles.container}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{company.name}</Text>
              <Text style={styles.subtitle}>
                {service.name}
                {service.priceFrom != null ? ` · from ${pounds(service.priceFrom)}` : ' · Price on request'}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityLabel="Close chat">
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.notice}>
            <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
            <Text style={styles.noticeText}>Your phone number and address stay private until you accept a quote.</Text>
          </View>
          {state?.open === false && (
            <ClosedNote title={state.next ? `Closed now, opens ${state.next}.` : 'Closed for now.'} style={{ margin: spacing.md, marginBottom: 0 }}>
              {state.next ? "You can send this now, but don't expect a reply before then." : 'You can send this now, but a reply may take a while.'}
            </ClosedNote>
          )}
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled">
              <Text style={styles.hint}>Your message is ready below. Change anything you like, then send it.</Text>
            </ScrollView>
            <View style={styles.composer}>
              <Select value={area} options={GIBRALTAR_AREAS} onSelect={setArea} placeholder="Add your area (optional)" title="Which area is it in?" />
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={text}
                  onChangeText={setText}
                  placeholder="Type a message..."
                  placeholderTextColor={colors.textFaint}
                  selectionColor={colors.primary}
                  multiline
                />
                <Pressable
                  style={[styles.send, (!text.trim() || sending) && { opacity: 0.45 }]}
                  onPress={send}
                  disabled={!text.trim() || sending}
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                >
                  {sending ? <ActivityIndicator size="small" color={colors.textInverse} /> : <Ionicons name="send" size={18} color={colors.textInverse} />}
                </Pressable>
              </View>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </View>
      <SignUpSheet
        visible={showSignUp && !customerProfile}
        onClose={() => setShowSignUp(false)}
        intro="Create a free account to send your message. Your details are only shared with a business once you accept their quote."
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(11, 23, 48, 0.35)', backdropFilter: 'blur(6px)' } as any,
  window: { backgroundColor: colors.surfaceAlt, width: '100%', maxWidth: 720, height: '86%', borderRadius: radius.xl, overflow: 'hidden', ...shadow.raised },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { fontSize: 17, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  close: { width: 34, height: 34, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  notice: { flexDirection: 'row', gap: 8, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  noticeText: { flex: 1, fontSize: 11.5, color: colors.textMuted, lineHeight: 16 },
  thread: { flexGrow: 1, justifyContent: 'flex-end', padding: spacing.lg },
  hint: { fontSize: 13, color: colors.textMuted, textAlign: 'center', lineHeight: 19 },
  composer: { padding: spacing.md, paddingTop: spacing.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginTop: spacing.sm },
  input: { flex: 1, minHeight: 66, maxHeight: 130, backgroundColor: colors.surfaceAlt, borderWidth: 1.5, borderColor: colors.accent, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 10, fontSize: 14, lineHeight: 20, color: colors.text, textAlignVertical: 'top' },
  send: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
