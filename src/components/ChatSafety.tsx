import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { colors, radius, spacing } from '../theme';
import { ChatBlock, ChatMessageSender, ServiceRequest } from '../types';
import { notify } from '../utils/alert';
import { Button, Card, Chip } from './ui';

const REASONS = ['Rude or abusive', 'Harassment', 'Inappropriate photo', 'Scam or asking for cash', 'Spam', 'Something else'];

/**
 * Report or block the other side of a chat. It sits inside the chat window, as
 * the accept page does, because an iPhone will not reliably open a second
 * window on top of one.
 */
export function ChatSafety({
  request,
  perspective,
  block,
  onBlockChange,
  onClose,
}: {
  request: ServiceRequest;
  perspective: ChatMessageSender;
  block: ChatBlock;
  onBlockChange: () => void;
  onClose: () => void;
}) {
  const { reportChat, setChatBlocked } = useApp();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<'report' | 'block' | null>(null);

  const other = perspective === 'customer' ? request.companyName : request.contact?.name ?? request.customerName;
  const blocked = block === 'me';
  const booked = request.status === 'accepted' || (request.status === 'pending' && !!request.quoteAccepted);
  const waiting = request.status === 'pending' && !request.quoteAccepted;

  async function handleReport() {
    if (!reason) {
      setProblem('Pick what is wrong first.');
      return;
    }
    setProblem(null);
    setBusy('report');
    const { error } = await reportChat(request.id, reason, details.trim());
    setBusy(null);
    if (error) {
      setProblem(error);
      return;
    }
    setReason('');
    setDetails('');
    notify('Report sent', 'The RockServ team will read this chat and look into it.');
  }

  async function handleBlock() {
    setBusy('block');
    const { error } = await setChatBlocked(request.id, !blocked);
    setBusy(null);
    if (error) {
      notify('Could not save', error);
      return;
    }
    onBlockChange();
    onClose();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card>
          <View style={styles.head}>
            <Ionicons name="flag-outline" size={18} color={colors.text} />
            <Text style={styles.title}>Report {other}</Text>
          </View>
          <Text style={styles.body}>RockServ will read this chat. {other} is not told that you reported them.</Text>
          <View style={styles.chips}>
            {REASONS.map((r) => (
              <Chip key={r} label={r} selected={reason === r} onPress={() => setReason(r)} />
            ))}
          </View>
          <TextInput
            style={styles.input}
            value={details}
            onChangeText={setDetails}
            placeholder="What happened? (optional)"
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.primary}
            maxLength={1000}
            multiline
          />
          {problem && <Text style={styles.problem}>{problem}</Text>}
          <Button title="Send report" onPress={handleReport} loading={busy === 'report'} disabled={busy !== null} />
        </Card>

        <Card>
          <View style={styles.head}>
            <Ionicons name="ban-outline" size={18} color={colors.text} />
            <Text style={styles.title}>{blocked ? `You blocked ${other}` : `Block ${other}`}</Text>
          </View>
          <Text style={styles.body}>
            {blocked
              ? 'Unblock them to send messages to each other again.'
              : `Neither of you can send messages, and ${perspective === 'customer' ? "you can't send them" : "they can't send you"} new requests. You can unblock them here later.`}
          </Text>
          {!blocked && booked && (
            <Text style={styles.warning}>This job stays booked. Blocking does not cancel it.</Text>
          )}
          {!blocked && waiting && perspective === 'business' && (
            <Text style={styles.warning}>If you don't want this job, decline the request too.</Text>
          )}
          <View style={{ marginTop: spacing.md }}>
            <Button
              title={blocked ? 'Unblock' : 'Block'}
              variant={blocked ? 'primary' : 'danger'}
              onPress={handleBlock}
              loading={busy === 'block'}
              disabled={busy !== null}
            />
          </View>
        </Card>
        <Button title="Back to the chat" variant="secondary" onPress={onClose} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, fontSize: 16, fontWeight: '800', color: colors.text },
  body: { fontSize: 13.5, lineHeight: 20, color: colors.textMuted, marginTop: spacing.sm },
  warning: { fontSize: 13.5, lineHeight: 20, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    minHeight: 80,
    fontSize: 14,
    color: colors.text,
    textAlignVertical: 'top',
    marginVertical: spacing.md,
  },
  problem: { fontSize: 13, fontWeight: '600', color: colors.danger, marginBottom: spacing.sm },
});
