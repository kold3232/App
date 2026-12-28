import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Chip } from './ui';
import { useIsDesktop } from '../lib/layout';
import { colors, radius, spacing } from '../theme';

export type HelpMode = 'cancel' | 'no_show' | 'problem';

const REASONS = ['Work not finished', 'Poor quality', 'Behaviour', 'Price changed', 'Damage', 'Something else'];

/**
 * One sheet for the three ways a customer can say a job has gone wrong:
 * cancelling it, the business not turning up, or anything else. Each says
 * plainly what happens next before anything is sent.
 */
export function JobHelpSheet({
  mode,
  businessName,
  isBooking,
  depositPaid,
  scheduledFor,
  onClose,
  onCancel,
  onReport,
}: {
  mode: HelpMode | null;
  businessName: string;
  // A request with a confirmed time reads as a booking.
  isBooking: boolean;
  depositPaid: number;
  scheduledFor?: string;
  onClose: () => void;
  onCancel: () => Promise<string | undefined>;
  onReport: (kind: 'no_show' | 'problem', reason: string, details: string) => Promise<string | undefined>;
}) {
  const isDesktop = useIsDesktop();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason('');
    setDetails('');
    setError(null);
    setBusy(false);
  }, [mode]);

  if (!mode) return null;

  // After the booked time work counts as started, and support handles it.
  const started = !!scheduledFor && new Date(scheduledFor).getTime() <= Date.now();
  const money = (n: number) => `£${n.toFixed(2)}`;

  let title = '';
  let body = '';
  let action = '';
  if (mode === 'cancel') {
    title = isBooking ? 'Cancel this booking?' : 'Cancel this request?';
    body =
      started
        ? 'The booked time has passed. To cancel now, email support@rockserv.gi with your name, the business and the job.'
        : depositPaid <= 0
        ? `Nothing has been paid, so there's no charge. ${businessName} will be told.`
        : `Your ${money(depositPaid)} deposit will be refunded in full. ${businessName} will be told.`;
    action = isBooking ? 'Yes, cancel booking' : 'Yes, cancel request';
  } else if (mode === 'no_show') {
    title = `${businessName} didn't show up?`;
    body = `Tell RockServ and we'll check with ${businessName}. If it's confirmed, you get a full refund of anything you paid.`;
    action = 'Send to RockServ';
  } else {
    title = 'Report a problem';
    body = 'The RockServ team will look into it and reply within 2 working days.';
    action = 'Send to RockServ';
  }

  async function submit() {
    if (mode === 'problem' && !reason) {
      setError('Pick what went wrong.');
      return;
    }
    setBusy(true);
    setError(null);
    const err = mode === 'cancel' ? await onCancel() : await onReport(mode!, mode === 'no_show' ? "Didn't show up" : reason, details.trim());
    setBusy(false);
    if (err) setError(err);
    else onClose();
  }

  const content = (
    <View style={[styles.sheet, isDesktop && styles.sheetDesktop]}>
      <View style={styles.headRow}>
        <Text style={styles.title}>{title}</Text>
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
          <Ionicons name="close" size={22} color={colors.textMuted} />
        </Pressable>
      </View>
      <Text style={styles.body}>{body}</Text>

      {mode === 'problem' && (
        <View style={styles.chips}>
          {REASONS.map((r) => (
            <Chip key={r} label={r} selected={reason === r} onPress={() => setReason(r)} />
          ))}
        </View>
      )}
      {mode !== 'cancel' && (
        <TextInput
          style={styles.input}
          value={details}
          onChangeText={setDetails}
          placeholder={mode === 'no_show' ? 'Anything we should know? (optional)' : 'Tell us what happened'}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.primary}
          multiline
        />
      )}
      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.actions}>
        <View style={{ flex: 1 }}>
          <Button title={mode === 'cancel' ? 'Keep it' : 'Back'} variant="secondary" onPress={onClose} />
        </View>
        {!(mode === 'cancel' && started) && (
          <View style={{ flex: 1.4 }}>
            <Button title={action} variant={mode === 'cancel' ? 'danger' : 'primary'} onPress={submit} loading={busy} />
          </View>
        )}
      </View>
    </View>
  );

  return (
    <Modal visible transparent animationType={isDesktop ? 'fade' : 'slide'} onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, isDesktop && styles.backdropDesktop]} onPress={onClose}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={isDesktop ? undefined : { width: '100%' }}>
          <Pressable onPress={() => {}}>{content}</Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(10,20,40,0.45)', justifyContent: 'flex-end' },
  backdropDesktop: { justifyContent: 'center', alignItems: 'center' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  sheetDesktop: { width: 480, borderRadius: radius.xl, paddingBottom: spacing.lg },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { fontSize: 18, fontWeight: '800', color: colors.text, flex: 1 },
  body: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: 4 },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    minHeight: 80,
    fontSize: 14,
    color: colors.text,
    textAlignVertical: 'top',
    marginTop: 4,
  },
  error: { fontSize: 13, color: colors.danger, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
});
