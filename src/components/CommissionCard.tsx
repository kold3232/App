import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card } from './ui';
import { CommissionPlan, CommissionSummary } from '../types';
import { useIsDesktop } from '../lib/layout';
import { colors, spacing } from '../theme';
import { longDay, percent, ratesInWords } from '../utils/commission';

const money = (n: number) => `£${n.toFixed(2)}`;

/**
 * The business's own view of what RockServ charges them. Everything is paid by
 * card, so commission comes out of the payment and there is never a bill.
 */
export function CommissionCard({ summary, plan }: { summary: CommissionSummary; plan: CommissionPlan }) {
  // Side by side on a computer, stacked on a phone.
  const isDesktop = useIsDesktop();
  const half = isDesktop ? { flex: 1 } : undefined;
  // Several listings: show takings per listing. One listing: leave it out.
  const multi = summary.listings.length > 1;
  const free = !plan.launched || !plan.freeUntil || Date.now() < new Date(plan.freeUntil).getTime();
  const big = free ? '0%' : plan.rateLow === plan.rateHigh ? percent(plan.rateLow) : `${percent(plan.rateLow)}, then ${percent(plan.rateHigh)}`;

  return (
    <View style={[isDesktop ? styles.row : styles.stack, { marginBottom: spacing.md }]}>
      <Card style={half}>
        <Text style={styles.title}>Your commission</Text>
        <Text style={[styles.big, free && { color: colors.success }]}>{big}</Text>
        <Text style={styles.note}>
          {!plan.launched || !plan.freeUntil
            ? 'Nothing before RockServ launches, and nothing for your first month after that.'
            : free
              ? `Jobs customers ask for before ${longDay(plan.freeUntil)} are free, even if you finish them later.`
              : `You pay ${ratesInWords(plan)}.`}{' '}
          {free ? `After that you pay ${ratesInWords(plan)}. ` : ''}
          {plan.founder
            ? `That is the founder rate${plan.planUntil ? `, until ${longDay(plan.planUntil)}` : ', for 12 months'}. `
            : plan.planUntil
              ? `That rate lasts until ${longDay(plan.planUntil)}. `
              : ''}
          It is taken automatically when the customer pays, so there is never a bill.
        </Text>
        {summary.strikes > 0 && (
          <Text style={styles.strikes}>
            No-show strikes: {summary.strikes} of 3. At 3 your account is suspended.
          </Text>
        )}
      </Card>

      {multi && (
        <Card style={half}>
          <Text style={styles.title}>By listing</Text>
          <Text style={styles.sub}>Completed jobs this month.</Text>
          {summary.listings.map((l) => (
            <View key={l.id} style={styles.itemRow}>
              <Text style={styles.itemLabel}>
                {l.name}
                {l.status === 'paused' ? ' (paused)' : ''}
              </Text>
              <Text style={styles.itemValue}>
                {money(l.monthValue)} · {l.jobs} job{l.jobs === 1 ? '' : 's'} in total
              </Text>
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  stack: { gap: spacing.md },
  title: { fontSize: 16, fontWeight: '800', color: colors.text },
  sub: { fontSize: 12.5, color: colors.textMuted, marginTop: 2 },
  big: { fontSize: 28, fontWeight: '800', color: colors.text, marginTop: spacing.sm },
  note: { fontSize: 12.5, color: colors.textMuted, marginTop: 4, lineHeight: 18 },
  strikes: { fontSize: 12.5, color: colors.danger, fontWeight: '700', marginTop: spacing.sm },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 2,
  },
  itemLabel: { flex: 1, fontSize: 13.5, color: colors.text },
  itemValue: { fontSize: 13.5, color: colors.text, fontWeight: '600' },
});
