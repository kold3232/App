import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { ChatMessageSender, JobMoney, JobPayment, ServiceRequest } from '../types';
import { colors, radius, spacing } from '../theme';
import { confirmAction, notify } from '../utils/alert';
import { bankDate } from '../utils/money';
import { Button } from './ui';

const money = (n: number) => `£${n.toFixed(2)}`;

/**
 * The money end of a job, for whichever side is looking at it.
 *
 * A customer sees what there is to pay and pays it. A business asks for a
 * deposit, sees what has landed, and can hand it back. Both read the same
 * rows — job_payments is written only by the edge functions, so what is shown
 * here is what Stripe actually confirmed, never what the app hoped happened.
 *
 * Deliberately quiet when there is nothing to do: a job with no quote, no
 * deposit and no completion renders nothing at all.
 */
export function JobPaymentBar({
  request,
  perspective,
  readOnly,
}: {
  request: ServiceRequest;
  perspective: ChatMessageSender;
  readOnly?: boolean;
}) {
  const {
    fetchJobPayments,
    fetchMoneyFor,
    payForJob,
    cancelDepositRequest,
    refundJobPayment,
    paymentAccount,
  } = useApp();

  const [payments, setPayments] = useState<JobPayment[]>([]);
  const [figures, setFigures] = useState<JobMoney | null>(null);
  const [busy, setBusy] = useState(false);
  // Paid on this phone, but Stripe has not told the server yet.
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    const [found, sums] = await Promise.all([fetchJobPayments(request.id), fetchMoneyFor([request.id])]);
    setPayments(found);
    setFigures(sums.get(request.id) ?? null);
  }, [fetchJobPayments, fetchMoneyFor, request.id]);

  // Again when a deposit lands, which happens on the server.
  useEffect(() => {
    void load();
  }, [load, request.depositPaidAt, request.status, request.jobValue]);

  // The card going through is not the last word: Stripe has to confirm it. Until
  // then there must be no Pay button to press a second time.
  useEffect(() => {
    if (!confirming) return;
    const timer = setInterval(() => void load(), 2000);
    const giveUp = setTimeout(() => setConfirming(false), 60000);
    return () => {
      clearInterval(timer);
      clearTimeout(giveUp);
    };
  }, [confirming, load]);
  const paidCount = payments.filter((p) => p.status === 'paid').length;
  useEffect(() => setConfirming(false), [paidCount]);

  const paidDeposit = payments.find((p) => p.kind === 'deposit' && p.status === 'paid');
  const paidFinal = payments.find((p) => p.kind === 'final' && p.status === 'paid');
  // Payments handed back in full. A part refund is noted beside its payment.
  const refunded = payments.filter((p) => p.status === 'refunded').reduce((sum, p) => sum + p.amount, 0);
  const refundedRow = refunded > 0 && <Row icon="return-down-back-outline" tone="info" label={`${money(refunded)} refunded`} />;
  const partRefund = (p: JobPayment) => (p.status === 'paid' && p.refundedAmount > 0 ? `${money(p.refundedAmount)} of it has been refunded.` : undefined);
  // The business's side: what went back, then when to expect the rest.
  const whenItArrives = (p: JobPayment) =>
    [partRefund(p), p.disputeStatus === 'open' ? "The customer's bank is questioning this payment. RockServ is dealing with it." : undefined, bankDate(p.availableOn)]
      .filter(Boolean)
      .join(' ') || undefined;

  const total = request.jobValue ?? request.quotedAmount ?? 0;
  const depositDue = request.depositAmount ?? 0;
  const balanceDue = request.status === 'completed' ? figures?.leftToPay ?? 0 : 0;

  async function handlePay(kind: 'deposit' | 'final') {
    setBusy(true);
    const { error, cancelled } = await payForJob(request.id, kind);
    setBusy(false);
    if (cancelled) return;
    if (error) {
      notify('Payment not taken', error);
      return;
    }
    setConfirming(true);
  }

  function handleRefund(payment: JobPayment) {
    confirmAction(
      `Refund ${money(payment.amount)}?`,
      'The money goes back to the customer and the RockServ commission on it is returned too. This cannot be undone.',
      'Refund',
      async () => {
        setBusy(true);
        const { error } = await refundJobPayment(payment.id);
        setBusy(false);
        if (error) {
          notify('Could not refund', error);
          return;
        }
        await load();
      }
    );
  }

  // Nothing more to pay or ask for once a job is off.
  if (request.status === 'declined') {
    // Some of it may have been the business's fair share, and kept.
    const back = figures?.refunded ?? refunded;
    if (back === 0) return null;
    return (
      <View style={styles.bar}>
        <Row icon="return-down-back-outline" tone="info" label={`${money(back)} refunded`} />
      </View>
    );
  }

  // --- Customer ------------------------------------------------------------
  if (perspective === 'customer') {
    const canPayDeposit = !!request.quoteAccepted && depositDue > 0 && !paidDeposit;
    const canPayBalance = request.status === 'completed' && balanceDue > 0 && !paidFinal;

    if (!canPayDeposit && !canPayBalance && !paidDeposit && !paidFinal && !refundedRow) return null;

    return (
      <View style={styles.bar}>
        {paidDeposit && (
          <Row
            icon="checkmark-circle"
            tone="good"
            label={`Deposit paid — ${money(paidDeposit.amount)}`}
            detail={partRefund(paidDeposit) ?? (paidFinal ? undefined : `Comes off the ${money(total)} total.`)}
          />
        )}
        {paidFinal && <Row icon="checkmark-circle" tone="good" label="Paid in full" detail={partRefund(paidFinal)} />}
        {refundedRow}

        {confirming && (canPayDeposit || canPayBalance) && (
          <Row icon="hourglass-outline" tone="info" label="Payment sent" detail="Waiting a moment for Stripe to confirm it." />
        )}

        {canPayDeposit && !readOnly && !confirming && (
          <>
            <Row
              icon="shield-outline"
              tone="info"
              label={`${money(depositDue)} deposit required`}
              detail={`The job can't be booked in until this is paid. It comes off the ${money(total)} total — you are not paying extra.`}
            />
            <Button
              title={busy ? 'Opening…' : `Pay ${money(depositDue)} deposit`}
              onPress={() => handlePay('deposit')}
              loading={busy}
              variant="accent"
            />
          </>
        )}

        {canPayBalance && !readOnly && !confirming && (
          <>
            <Row
              icon="briefcase-outline"
              tone="info"
              label="The job is finished"
              detail={
                paidDeposit
                  ? `${money(total)} total, less the ${money(paidDeposit.amount)} deposit you have already paid.`
                  : 'Payment is made here in RockServ.'
              }
            />
            <Button
              title={busy ? 'Opening…' : `Pay ${money(balanceDue)}`}
              onPress={() => handlePay('final')}
              loading={busy}
              variant="accent"
            />
          </>
        )}
      </View>
    );
  }

  // --- Business ------------------------------------------------------------
  if (readOnly) return null;

  // Nothing below is any use to a business that cannot yet be paid, and
  // saying so here is more useful than letting them ask for a deposit that
  // would fail at the card sheet.
  if (!paymentAccount.chargesEnabled) {
    if (!request.quoteAccepted) return null;
    return (
      <View style={styles.bar}>
        <Row
          icon="alert-circle-outline"
          tone="warn"
          label="Set up payments to get paid"
          detail="Customers pay by card in RockServ, so this one can't pay you until you finish Settings › Payments."
        />
      </View>
    );
  }

  const somethingToShow = request.quoteAccepted || payments.length > 0;
  if (!somethingToShow) return null;

  return (
    <View style={styles.bar}>
      {paidDeposit && (
        <View style={styles.paidRow}>
          <Row icon="checkmark-circle" tone="good" label={`Deposit paid — ${money(paidDeposit.amount)}`} detail={whenItArrives(paidDeposit)} />
          <Pressable onPress={() => handleRefund(paidDeposit)} disabled={busy} hitSlop={8}>
            <Text style={styles.refundLink}>Refund</Text>
          </Pressable>
        </View>
      )}
      {paidFinal && (
        <View style={styles.paidRow}>
          <Row icon="checkmark-circle" tone="good" label={`Paid in full — ${money(paidFinal.amount)}`} detail={whenItArrives(paidFinal)} />
          <Pressable onPress={() => handleRefund(paidFinal)} disabled={busy} hitSlop={8}>
            <Text style={styles.refundLink}>Refund</Text>
          </Pressable>
        </View>
      )}

      {refundedRow}

      {!paidDeposit && depositDue > 0 && (
        <View style={styles.paidRow}>
          <Row
            icon="hourglass-outline"
            tone="info"
            label={`${money(depositDue)} deposit required`}
            detail="The job is on hold until the customer pays it."
          />
          <Pressable onPress={() => cancelDepositRequest(request.id)} disabled={busy} hitSlop={8}>
            <Text style={styles.refundLink}>Cancel</Text>
          </Pressable>
        </View>
      )}

      {request.status === 'completed' && balanceDue > 0 && (
        <Row
          icon="hourglass-outline"
          tone="info"
          label={`${money(balanceDue)} due from the customer`}
          detail="They pay in the app. Your share lands in your Stripe account automatically."
        />
      )}
    </View>
  );
}

function Row({
  icon,
  label,
  detail,
  tone,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  detail?: string;
  tone: 'good' | 'info' | 'warn';
}) {
  const color = tone === 'good' ? colors.success : tone === 'warn' ? colors.danger : colors.primary;
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={16} color={color} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color }]}>{label}</Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, flex: 1 },
  rowLabel: { fontSize: 13.5, fontWeight: '700' },
  rowDetail: { fontSize: 12, color: colors.textMuted, marginTop: 2, lineHeight: 17 },
  paidRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  refundLink: { fontSize: 12, fontWeight: '700', color: colors.textFaint, textDecorationLine: 'underline' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: spacing.xs },
  toggleText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  input: {
    fontSize: 15,
    color: colors.text,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  formActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
});
