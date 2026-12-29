import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Card, EmptyState } from '../../components/ui';
import { CommissionCard } from '../../components/CommissionCard';
import { JobMoneyRows, useJobMoney } from '../../components/JobMoneyRows';
import { PaymentSetupBanner, usePaymentSetupGate } from '../../components/PaymentSetupGate';
import { Screen } from '../../components/Screen';
import { useApp } from '../../context/AppContext';
import { CommissionPlan, CommissionSummary, JobMoney, JobPayment, ServiceRequest } from '../../types';
import { colors, radius, spacing } from '../../theme';
import { notify } from '../../utils/alert';
import { bankDate } from '../../utils/money';

const money = (n: number) => `£${n.toFixed(2)}`;

type Line = {
  request: ServiceRequest;
  sums?: JobMoney;
  received: number;
  awaiting: number;
  // The latest day Stripe will have some of it ready to send on.
  availableOn?: string;
  state: 'paid' | 'awaiting' | 'deposit' | 'refunded' | 'none';
};

const STATE = {
  paid: { label: 'Paid', fg: colors.success, bg: colors.successBg },
  awaiting: { label: 'Awaiting payment', fg: colors.pending, bg: colors.pendingBg },
  deposit: { label: 'Deposit paid', fg: colors.info, bg: colors.infoBg },
  refunded: { label: 'Refunded', fg: colors.danger, bg: colors.dangerBg },
  none: { label: 'Not due yet', fg: colors.textMuted, bg: colors.surfaceAlt },
} as const;

/**
 * What a business has actually been paid, and what is still coming.
 *
 * Deliberately not the old invoices screen with the sign flipped. That one
 * existed to bill the business; this one exists to show them their money. The
 * number that matters is what lands in their account — the job value less
 * RockServ's cut — and it comes from the same figures the customer and RockServ
 * are shown, never from a sum done here.
 */
export default function EarningsScreen() {
  const {
    requests: allRequests,
    myListingIds,
    refreshRequests,
    fetchPaymentsFor,
    openPayoutsDashboard,
    fetchCommissionSummary,
    fetchCommissionPlan,
  } = useApp();
  const [commission, setCommission] = useState<CommissionSummary | null>(null);
  const [plan, setPlan] = useState<CommissionPlan | null>(null);
  useFocusEffect(
    useCallback(() => {
      void fetchCommissionSummary().then(setCommission);
      void fetchCommissionPlan().then(setPlan);
    }, [fetchCommissionSummary, fetchCommissionPlan])
  );
  const { locked } = usePaymentSetupGate();
  const [payments, setPayments] = useState<Map<string, JobPayment[]>>(new Map());
  const [refreshing, setRefreshing] = useState(false);
  const [opening, setOpening] = useState(false);

  // One account can be both a customer and a business, so `requests` also
  // holds jobs this account booked from other businesses. Those are money
  // going out, not coming in.
  const myJobs = useMemo(
    () => allRequests.filter((r) => myListingIds.has(r.companyId) && r.status !== 'declined'),
    [allRequests, myListingIds]
  );

  const figures = useJobMoney(myJobs);
  const jobIds = useMemo(() => myJobs.map((r) => r.id).join(','), [myJobs]);

  useFocusEffect(
    useCallback(() => {
      void refreshRequests();
    }, [refreshRequests])
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const ids = jobIds ? jobIds.split(',') : [];
      if (ids.length === 0) {
        setPayments(new Map());
        return;
      }
      void fetchPaymentsFor(ids).then((found) => {
        if (!cancelled) setPayments(found);
      });
      return () => {
        cancelled = true;
      };
    }, [fetchPaymentsFor, jobIds])
  );

  const lines = useMemo<Line[]>(() => {
    return myJobs
      .map((request) => {
        const sums = figures.get(request.id);
        const availableOn = (payments.get(request.id) ?? [])
          .filter((p) => p.status === 'paid')
          .map((p) => p.availableOn)
          .filter((d): d is string => !!d)
          .sort()
          .pop();

        let state: Line['state'] = 'none';
        if (!sums) state = 'none';
        else if (request.status === 'completed') state = sums.leftToPay > 0 ? 'awaiting' : sums.refunded >= sums.paid && sums.paid > 0 ? 'refunded' : 'paid';
        else if (sums.depositPaid > 0) state = 'deposit';
        // The job is on hold until the deposit lands.
        else if (sums.deposit) state = 'awaiting';

        return { request, sums, received: sums?.businessReceived ?? 0, awaiting: sums?.businessDue ?? 0, state, availableOn };
      })
      .filter((l) => l.received > 0 || l.awaiting > 0 || (l.sums?.refunded ?? 0) > 0)
      .sort((a, b) => {
        // Anything owed first — it is the only part that needs chasing.
        if ((a.state === 'awaiting') !== (b.state === 'awaiting')) return b.state === 'awaiting' ? 1 : -1;
        return new Date(b.request.createdAt).getTime() - new Date(a.request.createdAt).getTime();
      });
  }, [myJobs, payments, figures]);

  const totals = useMemo(
    () =>
      lines.reduce(
        (acc, l) => {
          acc.received += l.received;
          acc.awaiting += l.awaiting;
          return acc;
        },
        { received: 0, awaiting: 0 }
      ),
    [lines]
  );

  async function handleRefresh() {
    setRefreshing(true);
    await refreshRequests();
    setRefreshing(false);
  }

  async function handleOpenPayouts() {
    setOpening(true);
    const { error } = await openPayoutsDashboard();
    setOpening(false);
    if (error) notify('Could not open Stripe', error);
  }

  return (
    <Screen style={styles.container}>
      <FlatList
        data={lines}
        keyExtractor={(l) => l.request.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />
        }
        ListHeaderComponent={
          <View>
            <Text style={styles.title}>Earnings</Text>
            <Text style={styles.subtitle}>
              What customers have paid you through RockServ, after commission.
            </Text>

            <PaymentSetupBanner />

            <View style={styles.statRow}>
              <Card style={styles.statCard}>
                <Text style={styles.statValue}>{money(totals.received)}</Text>
                <Text style={styles.statLabel}>Paid to you</Text>
              </Card>
              <Card style={[styles.statCard, totals.awaiting > 0 && styles.statCardAwaiting]}>
                <Text style={[styles.statValue, totals.awaiting > 0 && { color: colors.pending }]}>
                  {money(totals.awaiting)}
                </Text>
                <Text style={styles.statLabel}>Still to come</Text>
              </Card>
            </View>

            {!locked && (
              <Pressable
                onPress={handleOpenPayouts}
                disabled={opening}
                style={({ pressed }) => [styles.payoutRow, pressed && styles.payoutRowPressed]}
              >
                <Ionicons name="business-outline" size={18} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.payoutTitle}>{opening ? 'Opening…' : 'View payouts on Stripe'}</Text>
                  <Text style={styles.payoutBody}>
                    When money reached your bank, and your payout schedule.
                  </Text>
                </View>
                <Ionicons name="open-outline" size={16} color={colors.textFaint} />
              </Pressable>
            )}

            {commission && plan && <CommissionCard summary={commission} plan={plan} />}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="cash-outline"
            title="Nothing yet"
            subtitle="Once a customer pays for a job, what you earned from it shows up here."
          />
        }
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        renderItem={({ item }) => {
          const tone = STATE[item.state];
          return (
            <Card>
              <View style={styles.row}>
                <Text style={styles.customer} numberOfLines={1}>
                  {item.request.contact?.companyName ?? item.request.contact?.name ?? item.request.customerName}
                </Text>
                <View style={[styles.badge, { backgroundColor: tone.bg }]}>
                  <Text style={[styles.badgeText, { color: tone.fg }]}>{tone.label}</Text>
                </View>
              </View>
              <Text style={styles.category}>
                Case #{item.request.caseNumber} · {item.request.categoryName}
              </Text>
              <JobMoneyRows money={item.sums} finished={item.request.status === 'completed'} mine />
              {item.received > 0 && bankDate(item.availableOn) && <Text style={styles.bankDate}>{bankDate(item.availableOn)}</Text>}
            </Card>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  list: { padding: spacing.lg, paddingBottom: spacing.xl * 2, flexGrow: 1 },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, letterSpacing: 0.1 },
  subtitle: { fontSize: 12.5, color: colors.textMuted, marginTop: 4, lineHeight: 18, marginBottom: spacing.md },
  statRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  statCard: { flex: 1 },
  statCardAwaiting: { borderWidth: 1, borderColor: colors.pending },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.success },
  statLabel: { fontSize: 11.5, color: colors.textMuted, marginTop: 4 },
  payoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  payoutRowPressed: { opacity: 0.85 },
  payoutTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  payoutBody: { fontSize: 11.5, color: colors.textMuted, marginTop: 2, lineHeight: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  customer: { fontSize: 15, fontWeight: '700', color: colors.text, flex: 1 },
  category: { fontSize: 12, color: colors.primary, fontWeight: '700', marginTop: 2 },
  bankDate: { fontSize: 12, color: colors.textMuted, marginTop: spacing.sm },
  badge: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: radius.pill },
  badgeText: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.2 },
});
