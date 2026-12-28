import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, EmptyState, StatusBadge } from '../../components/ui';
import { Screen } from '../../components/Screen';
import { ChatModal } from '../../components/ChatModal';
import { HelpMode, JobHelpSheet } from '../../components/JobHelpSheet';
import { StarRating } from '../../components/StarRating';
import { useApp } from '../../context/AppContext';
import { CustomerTabParamList } from '../../navigation/types';
import { JobPayment, JobReport, ServiceRequest } from '../../types';
import { notify } from '../../utils/alert';
import { useIsDesktop } from '../../lib/layout';
import { colors, radius, spacing } from '../../theme';
import { colorFromId } from '../../utils/color';
import { timeAgo, waitedLongEnoughForAlternative } from '../../utils/waiting';

type MyRequestsRouteProp = RouteProp<CustomerTabParamList, 'MyRequests'>;
type Filter = 'all' | 'active' | 'completed';

const money = (n: number) => `£${n.toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** "Fill-A-Skip" becomes FS, "Focus Security" becomes FS — two letters, no more. */
function initials(name: string): string {
  const words = name.replace(/[^a-zA-Z ]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

function shortDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function MyRequestsScreen() {
  const isDesktop = useIsDesktop();
  const {
    requests: allRequests,
    reviews,
    addReview,
    confirmCompletion,
    customerProfile,
    refreshRequests,
    fetchPaymentsFor,
    categories,
    businessListings,
    cancelRequest,
    reportJob,
    fetchMyReports,
    fetchMyOverdueJob,
  } = useApp();
  // Cancel / didn't show up / report a problem, for one job at a time.
  const [help, setHelp] = useState<{ mode: HelpMode; request: ServiceRequest } | null>(null);
  const [myReports, setMyReports] = useState<JobReport[]>([]);
  useFocusEffect(
    useCallback(() => {
      void fetchMyReports().then(setMyReports);
    }, [fetchMyReports])
  );
  const route = useRoute<MyRequestsRouteProp>();
  const navigation = useNavigation();
  const [filter, setFilter] = useState<Filter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeReviewId, setActiveReviewId] = useState<string | null>(null);
  const [draftRating, setDraftRating] = useState(0);
  const [draftComment, setDraftComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [chatRequestId, setChatRequestId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [payments, setPayments] = useState<Map<string, JobPayment[]>>(new Map());

  useFocusEffect(
    useCallback(() => {
      refreshRequests();
    }, [refreshRequests])
  );

  // A single account can hold both roles — only show requests this customer sent.
  const requests = useMemo(
    () => allRequests.filter((r) => r.customerId === customerProfile?.id),
    [allRequests, customerProfile?.id]
  );

  // What has actually been paid, so the card can lead with "pay" when that is
  // what the job is waiting on rather than burying it behind Chat.
  const requestIds = useMemo(() => requests.map((r) => r.id).join(','), [requests]);
  // Again when a chat closes, because that is where people pay.
  useFocusEffect(
    useCallback(() => {
      if (chatRequestId) return;
      let cancelled = false;
      const ids = requestIds ? requestIds.split(',') : [];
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
    }, [fetchPaymentsFor, requestIds, chatRequestId])
  );

  // Asked again whenever a payment lands or a chat closes, so it goes away as
  // soon as they have paid.
  const [overdue, setOverdue] = useState<{ requestId: string; companyName: string; due: number } | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!chatRequestId) void fetchMyOverdueJob().then(setOverdue);
    }, [fetchMyOverdueJob, chatRequestId, payments])
  );

  const chatRequest = requests.find((r) => r.id === chatRequestId) ?? null;

  useEffect(() => {
    const openRequestId = route.params?.openRequestId;
    if (openRequestId) {
      setChatRequestId(openRequestId);
      navigation.setParams({ openRequestId: undefined } as never);
    }
  }, [route.params?.openRequestId, navigation]);

  const counts = useMemo(
    () => ({
      all: requests.length,
      active: requests.filter((r) => r.status === 'pending' || r.status === 'accepted').length,
      completed: requests.filter((r) => r.status === 'completed').length,
    }),
    [requests]
  );

  const visible = useMemo(() => {
    if (filter === 'active') return requests.filter((r) => r.status === 'pending' || r.status === 'accepted');
    if (filter === 'completed') return requests.filter((r) => r.status === 'completed');
    return requests;
  }, [requests, filter]);

  async function handlePullToRefresh() {
    setRefreshing(true);
    await refreshRequests();
    setRefreshing(false);
  }

  function openReview(requestId: string) {
    setActiveReviewId(requestId);
    setDraftRating(0);
    setDraftComment('');
  }

  async function submitReview(requestId: string, companyId: string) {
    if (draftRating === 0) return;
    setSaving(true);
    const { error } = await addReview(requestId, companyId, draftRating, draftComment.trim());
    setSaving(false);
    if (error) {
      notify('Review not saved', error);
      return;
    }
    setActiveReviewId(null);
  }

  async function handleConfirm(requestId: string) {
    setSaving(true);
    const { error } = await confirmCompletion(requestId);
    setSaving(false);
    if (error) notify('Not confirmed', error);
  }

  /**
   * The one thing this job is waiting on, if anything. Everything on a card
   * competes for the same glance, so only one action is ever primary — and
   * when money is owed, that is the one.
   */
  function pendingAction(r: ServiceRequest): { label: string; kind: 'pay' | 'quote' | 'confirm' | 'rate' } | null {
    const paid = (payments.get(r.id) ?? []).filter((p) => p.status === 'paid');
    const depositPaid = !!r.depositPaidAt || paid.some((p) => p.kind === 'deposit');
    const balancePaid = paid.some((p) => p.kind === 'final');

    if (r.status === 'completed') {
      if (!balancePaid && r.jobValue != null) {
        const already = paid.reduce((sum, p) => sum + p.amount, 0);
        const due = Math.max(0, Math.round((r.jobValue - already) * 100) / 100);
        if (due > 0) return { label: `Pay ${money(due)}`, kind: 'pay' };
        // Covered by the deposit alone, so there is no final payment to come.
        if (paid.length > 0 && !balancePaid) return reviews.some((rv) => rv.requestId === r.id) ? null : { label: 'Rate job', kind: 'rate' };
      }
      // Paying the final bill in the app already says the job is done, so
      // only cash jobs still need the separate confirm step.
      if (!r.customerConfirmed && !balancePaid) return { label: 'Confirm it was done', kind: 'confirm' };
      if (!reviews.some((rv) => rv.requestId === r.id)) return { label: 'Rate job', kind: 'rate' };
      return null;
    }

    if (quoteWaiting(r)) {
      return { label: 'View quote', kind: 'quote' };
    }
    if (r.status !== 'declined' && r.quoteAccepted && r.depositAmount && !depositPaid) {
      return { label: `Pay ${money(r.depositAmount)} deposit`, kind: 'pay' };
    }
    return null;
  }

  /** There is a price to answer: the first quote, or one for extra work. */
  function quoteWaiting(r: ServiceRequest): boolean {
    return r.openQuoteAmount != null && (r.status === 'pending' || r.status === 'accepted');
  }

  /** Nobody has answered this yet, and the app should say so rather than imply it is normal. */
  function awaitingReply(r: ServiceRequest): boolean {
    return r.status === 'pending' && !r.firstBusinessReplyAt;
  }

  /**
   * Sends the same job to somebody else.
   *
   * Nothing is cancelled on the way out — the original request stays open, in
   * case the business does come back. Only the customer decides they have
   * waited long enough, because only they know whether this is a burst pipe or
   * a conservatory quote.
   */
  function tryAnotherBusiness(r: ServiceRequest) {
    const categoryId = categories.find((c) => c.name === r.categoryName)?.id;
    (navigation as any).navigate('Browse', {
      screen: categoryId ? 'CompanyList' : 'CategoryList',
      params: categoryId ? { categoryId, prefillFromRequestId: r.id } : undefined,
    });
  }

  /** Same business, job description already filled in from last time. */
  function bookAgain(r: ServiceRequest) {
    (navigation as any).navigate('Browse', {
      screen: 'RequestQuote',
      params: { companyId: r.companyId, prefillFromRequestId: r.id },
    });
  }

  /** The one line of status that sits under the business name. */
  function summaryLine(r: ServiceRequest): { icon: keyof typeof Ionicons.glyphMap; text: string; tone: string } {
    if (r.cancelledAt) {
      return { icon: 'close-circle-outline', text: r.cancelledBy === 'customer' ? 'You cancelled this' : r.cancelledBy === 'admin' ? 'Cancelled by RockServ' : 'Cancelled by the business', tone: colors.danger };
    }
    if (r.status === 'declined') {
      return { icon: 'close-circle-outline', text: 'Not taken on', tone: colors.danger };
    }
    if (r.shareAskedAt && !r.shareSettledAt) {
      return { icon: 'hourglass-outline', text: 'Cancelling: RockServ is agreeing a fair price', tone: colors.pending };
    }
    if (r.status === 'completed') {
      return { icon: 'checkmark-circle-outline', text: 'Job done', tone: colors.success };
    }
    if (quoteWaiting(r)) {
      return { icon: 'pricetag-outline', text: r.quoteAccepted ? `Extra work: ${money(r.openQuoteAmount ?? 0)} to accept` : 'Quote ready for you to accept', tone: colors.info };
    }
    if (r.scheduledFor) {
      return { icon: 'calendar-outline', text: shortDateTime(r.scheduledFor), tone: colors.success };
    }
    // Saying how long it has been is the whole point: a customer cannot tell a
    // busy tradesman from an abandoned account, and "waiting for a reply" on
    // its own reads the same on day one as it does on day five.
    if (awaitingReply(r)) {
      return {
        icon: 'hourglass-outline',
        text: `No reply yet · sent ${timeAgo(r.createdAt)}`,
        tone: waitedLongEnoughForAlternative(r.createdAt) ? colors.danger : colors.pending,
      };
    }
    if (r.status === 'pending' && !r.quoteAccepted) {
      return { icon: 'chatbubble-ellipses-outline', text: 'They have replied in the chat', tone: colors.info };
    }
    return { icon: 'hourglass-outline', text: 'Waiting for a time', tone: colors.pending };
  }

  const FILTERS: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'active', label: 'Active', count: counts.active },
    { id: 'completed', label: 'Completed', count: counts.completed },
  ];

  return (
    <Screen style={styles.container}>
      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        // Two columns of cards on a computer, one on a phone.
        key={isDesktop ? 'grid' : 'list'}
        numColumns={isDesktop ? 2 : 1}
        columnWrapperStyle={isDesktop ? { gap: spacing.md, alignItems: 'flex-start' } : undefined}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handlePullToRefresh} tintColor={colors.primary} />
        }
        ListHeaderComponent={
          <View>
            <Text style={styles.title}>My requests</Text>
            {overdue && (
              <Pressable style={styles.overdue} onPress={() => setChatRequestId(overdue.requestId)}>
                <Ionicons name="alert-circle" size={20} color={colors.danger} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.overdueTitle}>You owe {overdue.companyName} {money(overdue.due)}</Text>
                  <Text style={styles.overdueBody}>
                    It is more than 7 days late, so you can't send new requests until it's paid. If something isn't right, report a problem on the job.
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.danger} />
              </Pressable>
            )}
            <View style={styles.segment}>
              {FILTERS.map((f) => {
                const on = filter === f.id;
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => setFilter(f.id)}
                    style={[styles.segmentItem, on && styles.segmentItemOn]}
                  >
                    <Text style={[styles.segmentText, on && styles.segmentTextOn]}>
                      {f.label}
                      {f.count > 0 ? ` · ${f.count}` : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="clipboard-outline"
            title={filter === 'all' ? 'No requests yet' : `Nothing ${filter}`}
            subtitle={
              filter === 'all'
                ? 'Browse a category and request a quote to see it here.'
                : 'Switch to All to see your other requests.'
            }
          />
        }
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        renderItem={({ item }) => {
          const review = reviews.find((r) => r.requestId === item.id);
          const isReviewing = activeReviewId === item.id;
          const expanded = expandedId === item.id;
          const action = pendingAction(item);
          const summary = summaryLine(item);
          const amount = item.jobValue ?? item.quotedAmount;
          const refunded = (payments.get(item.id) ?? [])
            .reduce((sum, p) => sum + p.refundedAmount, 0);

          return (
            <View style={[styles.card, isDesktop && styles.cardDesktop]}>
              {/* Who, and where it stands. Nothing else competes up here. */}
              <View style={styles.head}>
                {(() => {
                  const logo = businessListings.find((b) => b.id === item.companyId)?.coverPhotoUrl;
                  return logo ? (
                    <Image source={{ uri: logo }} style={styles.logo} />
                  ) : (
                    <View style={[styles.avatar, { backgroundColor: colorFromId(item.companyId) }]}>
                      <Text style={styles.avatarText}>{initials(item.companyName)}</Text>
                    </View>
                  );
                })()}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.company} numberOfLines={1}>
                    {item.companyName}
                  </Text>
                  <Text style={styles.category} numberOfLines={1}>
                    {item.categoryName}
                  </Text>
                </View>
                <StatusBadge status={item.cancelledAt ? 'cancelled' : item.status} />
                {/* Everything the card leaves out lives behind this. A card
                    that shows all of it is the thing being fixed. */}
                <Pressable
                  onPress={() => setExpandedId(expanded ? null : item.id)}
                  hitSlop={8}
                  style={({ pressed }) => [styles.expandButton, pressed && styles.expandButtonPressed]}
                  accessibilityLabel={expanded ? 'Hide full details' : 'Show full details'}
                >
                  <Ionicons name={expanded ? 'remove' : 'add'} size={18} color={colors.primary} />
                </Pressable>
              </View>

              <View style={styles.summary}>
                <View style={styles.summaryLeft}>
                  <Ionicons name={summary.icon} size={14} color={summary.tone} />
                  <Text style={[styles.summaryText, { color: summary.tone }]} numberOfLines={1}>
                    {summary.text}
                  </Text>
                </View>
                {amount != null && <Text style={styles.amount}>{money(amount)}</Text>}
              </View>

              {isReviewing ? (
                <View style={styles.reviewBox}>
                  <Text style={styles.reviewLabel}>Rate this job</Text>
                  <StarRating rating={draftRating} onChange={setDraftRating} />
                  <TextInput
                    style={styles.commentInput}
                    value={draftComment}
                    onChangeText={setDraftComment}
                    placeholder="Add a comment (optional)"
                    placeholderTextColor={colors.textFaint}
                    selectionColor={colors.primary}
                    multiline
                  />
                  <View style={styles.actions}>
                    <View style={{ flex: 1 }}>
                      <Button
                        title="Submit"
                        onPress={() => submitReview(item.id, item.companyId)}
                        disabled={draftRating === 0 || saving}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button title="Cancel" variant="secondary" onPress={() => setActiveReviewId(null)} />
                    </View>
                  </View>
                </View>
              ) : (
                <View style={styles.actions}>
                  {/* A finished job's next step is usually the next job, and the
                      chat is still one tap away in the card's details. */}
                  {item.status === 'completed' && !action ? (
                    <View style={{ flex: 1 }}>
                      <Button title="Book again" variant="outline" onPress={() => bookAgain(item)} />
                    </View>
                  ) : item.status !== 'declined' || item.cancelledAt ? (
                    <View style={{ flex: 1 }}>
                      <Button title="Chat" variant="outline" onPress={() => setChatRequestId(item.id)} />
                    </View>
                  ) : null}
                  {action && (
                    <View style={{ flex: 1 }}>
                      <Button
                        title={action.label}
                        disabled={saving && action.kind === 'confirm'}
                        // Paying is the one action that must never look switched off.
                        variant={action.kind === 'pay' || action.kind === 'quote' ? 'accent' : 'primary'}
                        onPress={() => {
                          if (action.kind === 'rate') openReview(item.id);
                          else if (action.kind === 'confirm') handleConfirm(item.id);
                          else setChatRequestId(item.id);
                        }}
                      />
                    </View>
                  )}
                </View>
              )}

              {/* The way out, once the silence has gone on long enough to be
                  worth naming. A link rather than a button: taking it is the
                  customer's call, not the app's suggestion. */}
              {awaitingReply(item) && waitedLongEnoughForAlternative(item.createdAt) && !isReviewing && (
                <View style={styles.noReplyBox}>
                  <Text style={styles.noReplyText}>
                    {item.companyName} hasn't answered. Your request stays open in case they do.
                  </Text>
                  <Pressable onPress={() => tryAnotherBusiness(item)} hitSlop={8}>
                    <Text style={styles.noReplyLink}>Try another business →</Text>
                  </Pressable>
                </View>
              )}

              {item.cancelledAt && (
                <View style={styles.noReplyBox}>
                  <Text style={styles.noReplyText}>
                    {item.cancelledBy === 'customer'
                      ? 'You cancelled this job.'
                      : item.cancelledBy === 'admin'
                        ? 'RockServ cancelled this job.'
                        : `${item.companyName} had to cancel this job.`}
                    {refunded > 0 ? ` Your ${money(refunded)} is being refunded in full. Banks can take 5 to 10 days to show it.` : ''}
                  </Text>
                  <Pressable onPress={() => tryAnotherBusiness(item)} hitSlop={8}>
                    <Text style={styles.noReplyLink}>Find another business →</Text>
                  </Pressable>
                </View>
              )}

              {review && !isReviewing && (
                <View style={styles.yourReview}>
                  <StarRating rating={review.rating} size={14} />
                  {review.comment ? <Text style={styles.reviewComment}>{review.comment}</Text> : null}
                </View>
              )}

              {expanded && (
                <View style={styles.details}>
                  <Text style={styles.detailLabel}>Your request</Text>
                  {item.jobDetails ? (
                    <Text style={styles.detailBody}>{item.jobDetails}</Text>
                  ) : (
                    <Text style={styles.detailMeta}>No description was given.</Text>
                  )}

                  <View style={styles.detailRow}>
                    <Ionicons name="location-outline" size={13} color={colors.textFaint} />
                    <Text style={styles.detailMeta}>{item.contact?.address || item.area || 'No address given'}</Text>
                  </View>

                  {item.preferredDate ? (
                    <View style={styles.detailRow}>
                      <Ionicons name="calendar-outline" size={13} color={colors.textFaint} />
                      <Text style={styles.detailMeta}>You asked for {item.preferredDate}</Text>
                    </View>
                  ) : null}

                  {item.scheduledFor ? (
                    <View style={styles.detailRow}>
                      <Ionicons name="checkmark-circle-outline" size={13} color={colors.success} />
                      <Text style={styles.detailMeta}>Confirmed for {shortDateTime(item.scheduledFor)}</Text>
                    </View>
                  ) : null}

                  <View style={styles.detailRow}>
                    <Ionicons name="pricetag-outline" size={13} color={colors.textFaint} />
                    <Text style={styles.detailMeta}>
                      Case #{item.caseNumber} · {item.type === 'instant' ? 'Instant booking' : 'Quote request'} · sent{' '}
                      {shortDate(item.createdAt)}
                    </Text>
                  </View>

                  {item.quotedAmount != null ? (
                    <View style={styles.detailRow}>
                      <Ionicons name="document-text-outline" size={13} color={colors.textFaint} />
                      <Text style={styles.detailMeta}>
                        Quoted {money(item.quotedAmount)}
                        {item.quoteAccepted ? ' · accepted' : ' · not accepted yet'}
                      </Text>
                    </View>
                  ) : null}

                  {item.jobValue != null && item.jobValue !== item.quotedAmount ? (
                    <View style={styles.detailRow}>
                      <Ionicons name="cash-outline" size={13} color={colors.textFaint} />
                      <Text style={styles.detailMeta}>Final price {money(item.jobValue)}</Text>
                    </View>
                  ) : null}

                  {/* What has actually been paid, and what has not. The whole
                      point of the panel is that nothing is left to guess at. */}
                  {(() => {
                    const paid = (payments.get(item.id) ?? []).filter((p) => p.status === 'paid');
                    const rows: React.ReactNode[] = [];
                    if (item.depositAmount && !item.cancelledAt) {
                      const depositPaid = !!item.depositPaidAt || paid.some((p) => p.kind === 'deposit');
                      rows.push(
                        <View style={styles.detailRow} key="deposit">
                          <Ionicons
                            name={depositPaid ? 'checkmark-circle-outline' : 'hourglass-outline'}
                            size={13}
                            color={depositPaid ? colors.success : colors.pending}
                          />
                          <Text style={styles.detailMeta}>
                            Deposit {money(item.depositAmount)} · {depositPaid ? 'paid' : 'not paid yet'}
                          </Text>
                        </View>
                      );
                    }
                    const balance = paid.find((p) => p.kind === 'final');
                    if (balance) {
                      rows.push(
                        <View style={styles.detailRow} key="balance">
                          <Ionicons name="checkmark-circle-outline" size={13} color={colors.success} />
                          <Text style={styles.detailMeta}>
                            Balance {money(balance.amount)} · paid
                            {balance.paidAt ? ` ${shortDate(balance.paidAt)}` : ''}
                          </Text>
                        </View>
                      );
                    }
                    return rows.length > 0 ? <>{rows}</> : null;
                  })()}

                  {/* The ways out when something goes wrong. Kept in the details
                      so they are there when needed without crowding the card. */}
                  {(() => {
                    const open = myReports.filter((rep) => rep.requestId === item.id && rep.status === 'open');
                    const canCancel = !item.cancelledAt && (item.status === 'pending' || item.status === 'accepted');
                    const canNoShow =
                      item.status === 'accepted' &&
                      !!item.scheduledFor &&
                      new Date(item.scheduledFor).getTime() < Date.now() &&
                      !open.some((rep) => rep.kind === 'no_show');
                    const canReport =
                      !item.cancelledAt &&
                      (item.status === 'accepted' || item.status === 'completed') &&
                      !open.some((rep) => rep.kind === 'problem');
                    if (!canCancel && !canNoShow && !canReport && open.length === 0) return null;
                    return (
                      <View style={styles.helpBox}>
                        {open.length > 0 && (
                          <View style={styles.detailRow}>
                            <Ionicons name="shield-checkmark-outline" size={13} color={colors.info} />
                            <Text style={[styles.detailMeta, { color: colors.info }]}>
                              Reported to RockServ. We'll be in touch.
                            </Text>
                          </View>
                        )}
                        <View style={styles.helpLinks}>
                          {canCancel && (
                            <Pressable onPress={() => setHelp({ mode: 'cancel', request: item })} hitSlop={6}>
                              <Text style={styles.helpLink}>{item.scheduledFor ? 'Cancel booking' : 'Cancel request'}</Text>
                            </Pressable>
                          )}
                          {canNoShow && (
                            <Pressable onPress={() => setHelp({ mode: 'no_show', request: item })} hitSlop={6}>
                              <Text style={styles.helpLink}>Business didn't show up</Text>
                            </Pressable>
                          )}
                          {canReport && (
                            <Pressable onPress={() => setHelp({ mode: 'problem', request: item })} hitSlop={6}>
                              <Text style={[styles.helpLink, { color: colors.danger }]}>Report a problem</Text>
                            </Pressable>
                          )}
                        </View>
                      </View>
                    );
                  })()}
                </View>
              )}
            </View>
          );
        }}
      />

      <JobHelpSheet
        mode={help?.mode ?? null}
        businessName={help?.request.companyName ?? ''}
        isBooking={!!help?.request.scheduledFor}
        scheduledFor={help?.request.scheduledFor}
        depositPaid={
          help
            ? (payments.get(help.request.id) ?? [])
                .filter((p) => p.status === 'paid' && p.kind === 'deposit')
                .reduce((sum, p) => sum + p.amount, 0)
            : 0
        }
        onClose={() => setHelp(null)}
        onCancel={async () => {
          if (!help) return undefined;
          const { error, refunded } = await cancelRequest(help.request.id);
          if (error) return error;
          notify(
            'Cancelled',
            refunded
              ? `Your £${refunded.toFixed(2)} deposit is on its way back to your card.`
              : `${help.request.companyName} has been told.`
          );
          return undefined;
        }}
        onReport={async (kind, reason, details) => {
          if (!help) return undefined;
          const { error } = await reportJob(help.request.id, kind, reason, details);
          if (error) return error;
          setMyReports(await fetchMyReports());
          notify('Sent to RockServ', "Thanks for telling us. We'll look into it and get back to you.");
          return undefined;
        }}
      />

      {chatRequest && (
        <ChatModal
          visible
          request={chatRequest}
          perspective="customer"
          onClose={() => setChatRequestId(null)}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  overdue: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.dangerBg, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.sm, marginBottom: spacing.sm },
  overdueTitle: { fontSize: 14.5, fontWeight: '800', color: colors.danger },
  overdueBody: { fontSize: 12.5, lineHeight: 18, color: colors.text, marginTop: 2 },
  cardDesktop: { flex: 1, maxWidth: '49.4%' },
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  list: { padding: spacing.lg, paddingBottom: spacing.xl * 2, flexGrow: 1 },
  title: { fontSize: 25, fontWeight: '800', color: colors.text, letterSpacing: 0.1 },

  segment: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    padding: 4,
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  segmentItem: { flex: 1, paddingVertical: 8, borderRadius: radius.pill, alignItems: 'center' },
  segmentItemOn: { backgroundColor: colors.primary },
  segmentText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  segmentTextOn: { color: colors.textInverse },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.md,
    gap: spacing.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logo: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  avatar: { width: 38, height: 38, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.textInverse, fontWeight: '800', fontSize: 13, letterSpacing: 0.3 },
  company: { fontSize: 16, fontWeight: '800', color: colors.text },
  category: { fontSize: 12, color: colors.textMuted, marginTop: 1 },

  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
  },
  summaryLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
  summaryText: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  amount: { fontSize: 15, fontWeight: '800', color: colors.text },

  actions: { flexDirection: 'row', gap: spacing.sm },

  reviewBox: { gap: spacing.sm },
  reviewLabel: { fontSize: 13, fontWeight: '700', color: colors.text },
  commentInput: {
    fontSize: 14,
    color: colors.text,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.sm,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  noReplyBox: {
    gap: 6,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
  },
  noReplyText: { fontSize: 12.5, color: colors.textMuted, lineHeight: 18 },
  noReplyLink: { fontSize: 13, fontWeight: '800', color: colors.primary },

  yourReview: { gap: 4 },
  reviewComment: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },

  expandButton: {
    width: 30,
    height: 30,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandButtonPressed: { opacity: 0.6 },

  helpBox: { gap: 6, marginTop: 4, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  helpLinks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: 6 },
  helpLink: { fontSize: 13, fontWeight: '700', color: colors.primary },
  details: { gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm },
  detailLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.textFaint,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  detailBody: { fontSize: 13.5, color: colors.text, lineHeight: 19 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  detailMeta: { fontSize: 12.5, color: colors.textMuted, flex: 1 },
});
