import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { QuoteTerms, ServiceRequest } from '../types';
import { colors, radius, spacing } from '../theme';
import { notify } from '../utils/alert';
import { Button } from './ui';

/**
 * The only place a customer can accept a quote. The words, the boxes and the
 * button all come from the server, which keeps a copy of exactly what was
 * shown. It sits inside the chat window rather than in one of its own, because
 * the card sheet has to open on top of it.
 */
export function AcceptQuote({ request, quoteId, onClose }: { request: ServiceRequest; quoteId: string; onClose: () => void }) {
  const { fetchQuoteTerms, acceptQuote, payForJob, refreshRequests } = useApp();
  const [terms, setTerms] = useState<QuoteTerms | null>(null);
  const [ticked, setTicked] = useState<boolean[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const show = useCallback((next: QuoteTerms) => {
    setTerms(next);
    setTicked(next.boxes.map(() => false));
  }, []);

  const load = useCallback(async () => {
    setProblem(null);
    const { terms: next, error } = await fetchQuoteTerms(request.id, quoteId);
    if (next) show(next);
    else setProblem(error ?? 'Could not load the quote. Please try again.');
  }, [fetchQuoteTerms, request.id, quoteId, show]);

  useEffect(() => {
    void load();
  }, [load]);

  // The card going through is not the booking: Stripe has to tell the server.
  // That usually takes a second or two, so keep looking for a little while.
  useEffect(() => {
    if (!confirming) return;
    if (request.quoteAccepted) {
      notify('Booked', `Your deposit is paid and ${request.companyName} has been told.`);
      onClose();
      return;
    }
    const timer = setInterval(() => void refreshRequests(), 2500);
    const giveUp = setTimeout(() => {
      notify('Payment sent', 'We are waiting for Stripe to confirm it. The job shows as accepted as soon as it does.');
      onClose();
    }, 30000);
    return () => {
      clearInterval(timer);
      clearTimeout(giveUp);
    };
  }, [confirming, request.quoteAccepted, request.companyName, refreshRequests, onClose]);

  async function handleAccept() {
    if (!terms) return;
    setBusy(true);
    setProblem(null);
    const result = await acceptQuote(request.id, quoteId, terms.version, terms.boxes.length);
    if (result.terms) show(result.terms);
    if (result.error) {
      setBusy(false);
      setProblem(result.error);
      return;
    }
    if (result.booked) {
      setBusy(false);
      notify('Quote accepted', `${request.companyName} has been told. There is a copy of what you agreed in this chat.`);
      onClose();
      return;
    }
    const paid = await payForJob(request.id, 'deposit');
    setBusy(false);
    if (paid.cancelled) setProblem("The deposit hasn't been paid, so the job isn't booked yet.");
    else if (paid.error) setProblem(`${paid.error} The job isn't booked yet.`);
    else setConfirming(true);
  }

  if (confirming) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.waiting}>Paid. Booking your job…</Text>
      </View>
    );
  }
  if (!terms) {
    return (
      <View style={styles.center}>
        {problem ? (
          <>
            <Text style={styles.problem}>{problem}</Text>
            <View style={styles.centerButtons}>
              <Button title="Try again" onPress={load} />
              <Button title="Back to the chat" variant="secondary" onPress={onClose} />
            </View>
          </>
        ) : (
          <ActivityIndicator color={colors.primary} size="large" />
        )}
      </View>
    );
  }

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
      {terms.sections.map((s) => (
        <View key={s.heading} style={styles.section}>
          <Text style={styles.heading}>{s.heading}</Text>
          {s.lines.map((line) => (
            <View key={line} style={styles.lineRow}>
              {s.bullets && <Text style={styles.line}>•</Text>}
              <Text style={[styles.line, { flex: 1 }]}>{line}</Text>
            </View>
          ))}
        </View>
      ))}

      {terms.boxes.map((box, i) => (
        <Pressable
          key={box}
          style={styles.boxRow}
          onPress={() => setTicked((prev) => prev.map((t, k) => (k === i ? !t : t)))}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !!ticked[i] }}
          accessibilityLabel={box}
        >
          <Ionicons name={ticked[i] ? 'checkbox' : 'square-outline'} size={24} color={ticked[i] ? colors.primary : colors.textMuted} />
          <Text style={styles.boxText}>{box}</Text>
        </Pressable>
      ))}

      {problem && <Text style={styles.problem}>{problem}</Text>}
      <Button title={terms.button} onPress={handleAccept} loading={busy} disabled={!ticked.every(Boolean)} variant="accent" />
      <Pressable onPress={onClose} disabled={busy} hitSlop={8} style={styles.back}>
        <Text style={styles.backText}>Back to the chat</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  section: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: 6 },
  heading: { fontSize: 12, fontWeight: '800', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
  lineRow: { flexDirection: 'row', gap: 8 },
  line: { fontSize: 14, lineHeight: 20, color: colors.text },
  boxRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 6 },
  boxText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text, fontWeight: '600' },
  problem: { fontSize: 14, lineHeight: 20, color: colors.danger, fontWeight: '600' },
  back: { alignItems: 'center', paddingVertical: 6 },
  backText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md },
  centerButtons: { alignSelf: 'stretch', gap: spacing.sm },
  waiting: { fontSize: 15, fontWeight: '700', color: colors.text },
});
