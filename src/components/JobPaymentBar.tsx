import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { ChatMessageSender, JobPayment, ServiceRequest } from '../types';
import { colors, spacing } from '../theme';
import { confirmAction, notify } from '../utils/alert';
import { Button } from './ui';

const money = (n: number) => `£${n.toFixed(2)}`;

/**
 * The money end of a job, for whichever side is looking at it.
 *
 * Most jobs are paid for in the chat, when the quote is accepted, and all this
 * does is say so. Older jobs and instant bookings are paid for here once they
 * are finished. A business can hand a payment back. Both read the same
 * rows — job_payments is written only by the edge functions, so what is shown
 * here is what Stripe actually confirmed, never what the app hoped happened.
 *
 * Deliberately quiet when there is nothing to do: a job with no quote, no
 * payment and no completion renders nothing at all.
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
    payForJob,
    cancelDepositRequest,
    refundJobPayment,
    paymentAccount,
  } = useApp();

  const [payments, setPayments] = useState<JobPayment[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setPayments(await fetchJobPayments(request.id));
  }, [fetchJobPayments, request.id]);

  useEffect(() => {
    void load();
  }, [load, request.paidAmount]);

  const paidDeposit = payments.find((p) => p.kind === 'deposit' && p.status === 'paid');
  const paidFinal = payments.find((p) => p.kind === 'final' && p.status === 'paid');
  const paidExtras = payments.filter((p) => p.kind === 'extra' && p.status === 'paid');
  const refunded = payments.filter((p) => p.status === 'refunded').reduce((sum, p) => sum + p.amount, 0);
  const paidUpFront = request.paidAmount != null;

  const total = request.jobValue ?? request.quotedAmount ?? 0;
  const depositDue = request.depositAmount ?? 0;
  // A job paid for up front and then refunded is not owed again.
  const balanceDue = request.jobValue && !paidUpFront ? Math.max(0, request.jobValue - (paidDeposit?.amount ?? 0)) : 0;

  async function handlePay(kind: 'deposit' | 'final') {
    setBusy(true);
    const { error, cancelled } = await payForJob(request.id, kind);
    setBusy(false);
    if (cancelled) return;
    if (error) {
      notify('Payment not taken', error);
      return;
    }
    await load();
    notify(
      'Paid',
      kind === 'deposit'
        ? 'Your deposit has been sent. It comes off the final bill.'
        : 'Thanks — the job is paid in full.'
    );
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
    if (refunded === 0) return null;
    return (
      <View style={styles.bar}>
        <Row icon="return-down-back-outline" tone="info" label={`${money(refunded)} refunded in full`} />
      </View>
    );
  }

  // --- Customer ------------------------------------------------------------
  if (perspective === 'customer') {
    const canPayDeposit = !!request.quoteAccepted && depositDue > 0 && !paidDeposit;
    const canPayBalance = request.status === 'completed' && balanceDue > 0 && !paidFinal;

    if (!canPayDeposit && !canPayBalance && !paidDeposit && !paidFinal) return null;

    return (
      <View style={styles.bar}>
        {paidDeposit && (
          <Row
            icon="checkmark-circle"
            tone="good"
            label={`Deposit paid — ${money(paidDeposit.amount)}`}
            detail={paidFinal ? undefined : `Comes off the ${money(total)} total.`}
          />
        )}
        {paidUpFront && request.status !== 'completed' && paidFinal ? (
          <Row
            icon="checkmark-circle"
            tone="good"
            label={`Paid — ${money(request.paidAmount ?? 0)}`}
            detail="There is nothing more to pay unless you accept a quote for extra work."
          />
        ) : paidFinal ? (
          <Row icon="checkmark-circle" tone="good" label="Paid in full" />
        ) : null}

        {canPayDeposit && !readOnly && (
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
            />
          </>
        )}

        {canPayBalance && !readOnly && (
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
            />
          </>
        )}
      </View>
    );
  }

  // --- Business ------------------------------------------------------------
  if (readOnly) return null;

  // Nobody can accept a quote from a business that cannot yet be paid, so say
  // so before they wonder why.
  if (!paymentAccount.chargesEnabled) {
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
          <Row icon="checkmark-circle" tone="good" label={`Deposit paid — ${money(paidDeposit.amount)}`} />
          <Pressable onPress={() => handleRefund(paidDeposit)} disabled={busy} hitSlop={8}>
            <Text style={styles.refundLink}>Refund</Text>
          </Pressable>
        </View>
      )}
      {paidFinal && (
        <View style={styles.paidRow}>
          <Row
            icon="checkmark-circle"
            tone="good"
            label={paidUpFront ? `Payment accepted — ${money(paidFinal.amount)}` : `Paid in full — ${money(paidFinal.amount)}`}
            detail={
              paidUpFront && request.status !== 'completed'
                ? 'This is the price of the job. For extra work, send a new quote before you finish.'
                : undefined
            }
          />
          {/* Before the job is done, giving the money back means cancelling. */}
          {(!paidUpFront || request.status === 'completed') && (
            <Pressable onPress={() => handleRefund(paidFinal)} disabled={busy} hitSlop={8}>
              <Text style={styles.refundLink}>Refund</Text>
            </Pressable>
          )}
        </View>
      )}
      {paidExtras.map((extra) => (
        <View style={styles.paidRow} key={extra.id}>
          <Row icon="checkmark-circle" tone="good" label={`Extra work paid — ${money(extra.amount)}`} />
          <Pressable onPress={() => handleRefund(extra)} disabled={busy} hitSlop={8}>
            <Text style={styles.refundLink}>Refund</Text>
          </Pressable>
        </View>
      ))}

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

      {request.status === 'completed' && !paidFinal && !paidUpFront && (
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
});
