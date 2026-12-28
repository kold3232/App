import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { JobMoney, ServiceRequest } from '../types';
import { colors, spacing } from '../theme';
import { formatMoney } from '../utils/money';

/**
 * The figures for these jobs, fetched again whenever the list is. Pass a list
 * that only changes when the jobs do, or it will never stop fetching.
 */
export function useJobMoney(jobs: ServiceRequest[], again?: unknown): Map<string, JobMoney> {
  const { fetchMoneyFor } = useApp();
  const [figures, setFigures] = useState<Map<string, JobMoney>>(new Map());
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void fetchMoneyFor(jobs.map((r) => r.id)).then((found) => {
        if (!cancelled) setFigures(found);
      });
      return () => {
        cancelled = true;
      };
    }, [fetchMoneyFor, jobs, again])
  );
  return figures;
}

/**
 * The money on one job, line by line. The customer, the business and RockServ
 * all get this, from the same figures, so nobody is ever looking at a different
 * sum. A customer is not sent the commission lines at all.
 *
 * `mine` is for the business reading about its own job.
 */
export function JobMoneyRows({ money, finished, mine }: { money?: JobMoney; finished: boolean; mine?: boolean }) {
  if (!money || (money.price == null && money.paid === 0)) return null;
  const rows: [string, number, string?][] = [];
  if (money.price != null) rows.push([finished ? 'Final price' : 'Agreed price', money.price]);
  if (money.deposit != null) rows.push([money.depositPaid > 0 ? 'Deposit, paid' : money.paid > 0 && money.refunded > 0 ? 'Deposit, refunded' : 'Deposit, not paid yet', money.deposit]);
  rows.push(['Paid so far', money.paid]);
  if (money.refunded > 0) rows.push(['Refunded', money.refunded, colors.danger]);
  rows.push(['Left to pay', money.leftToPay, money.leftToPay > 0 ? colors.pending : undefined]);
  if (money.commission != null) rows.push(['RockServ commission', money.commission]);
  if (money.businessReceived != null) rows.push([mine ? 'Paid to you' : 'Paid to the business', money.businessReceived, colors.success]);
  if (money.businessDue) rows.push([mine ? 'Still to come to you' : 'Still to come to the business', money.businessDue]);
  return (
    <View style={styles.box}>
      {rows.map(([label, amount, tone]) => (
        <View key={label} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Text style={[styles.amount, tone ? { color: tone } : null]}>{formatMoney(amount)}</Text>
        </View>
      ))}
      {money.dispute === 'open' && <Text style={styles.note}>The customer's bank is questioning a payment.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, gap: 5 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  label: { fontSize: 13, color: colors.textMuted },
  amount: { fontSize: 13, fontWeight: '700', color: colors.text },
  note: { fontSize: 12.5, color: colors.danger, fontWeight: '600', marginTop: 2 },
});
