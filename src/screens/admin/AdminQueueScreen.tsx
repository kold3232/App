import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, EmptyState, SectionLabel } from '../../components/ui';
import { ChatModal } from '../../components/ChatModal';
import { Screen } from '../../components/Screen';
import { useApp } from '../../context/AppContext';
import { listingCertificateCheck, vettingChecks } from '../../lib/vetting';
import { AdminAlert, JobReport, UnpaidJob } from '../../types';
import { colors, radius, spacing } from '../../theme';
import { notify } from '../../utils/alert';

export default function AdminQueueScreen() {
  const {
    adminBusinesses,
    categories,
    approveAdminApplication,
    rejectAdminApplication,
    employeeAccessRequests,
    refreshEmployeeAccessRequests,
    reviewEmployeeAccessRequest,
    adminListings,
    refreshAdminListings,
    approveListing,
    rejectListing,
    requests,
    refreshRequests,
    fetchOpenReports,
    fetchAdminAlerts,
    fetchUnpaidJobs,
    closeAdminAlert,
    resolveReport,
    setVettingWaived,
  } = useApp();
  const [reports, setReports] = useState<JobReport[]>([]);
  const [reportNote, setReportNote] = useState<Record<string, string>>({});
  const [alerts, setAlerts] = useState<AdminAlert[]>([]);
  const [openChatId, setOpenChatId] = useState<string | null>(null);
  const [unpaid, setUnpaid] = useState<UnpaidJob[]>([]);
  const loadReports = useCallback(() => {
    void fetchUnpaidJobs().then(setUnpaid);
    void fetchOpenReports().then(setReports);
    void fetchAdminAlerts().then(setAlerts);
  }, [fetchOpenReports, fetchAdminAlerts, fetchUnpaidJobs]);
  const navigation = useNavigation<any>();
  const [rejectingListingId, setRejectingListingId] = useState<string | null>(null);
  const [listingReason, setListingReason] = useState('');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [seatsById, setSeatsById] = useState<Record<string, string>>({});
  const [adminNote, setAdminNote] = useState('');

  useFocusEffect(
    useCallback(() => {
      refreshEmployeeAccessRequests();
      refreshAdminListings();
      refreshRequests();
      loadReports();
    }, [refreshEmployeeAccessRequests, refreshAdminListings, refreshRequests, loadReports])
  );

  const pending = adminBusinesses.filter((b) => b.applicationStatus === 'pending');
  const pendingSeatRequests = employeeAccessRequests.filter((r) => r.status === 'pending');
  // New listings from businesses that are already approved. A business still
  // in the application queue has its listings approved along with it.
  const approvedBusinessIds = new Set(
    adminBusinesses.filter((b) => b.applicationStatus === 'approved').map((b) => b.id)
  );
  const pendingListings = adminListings.filter(
    (l) => l.listingStatus === 'pending' && approvedBusinessIds.has(l.businessId)
  );

  // Everything that needs a person, in one glance. The tiles below jump to
  // where each thing is handled; the first three are handled on this page.
  const docsToCheck = adminBusinesses.filter((b) => b.verificationStatus === 'pending').length;
  const complaints = adminBusinesses.reduce((sum, b) => sum + b.flags.length, 0);
  const twoDaysAgo = Date.now() - 48 * 3600 * 1000;
  const unanswered = requests.filter(
    (r) => r.status === 'pending' && !r.firstBusinessReplyAt && new Date(r.createdAt).getTime() < twoDaysAgo
  ).length;
  // Both kinds are kept in one list, and told apart by how the key starts.
  const chatAlerts = alerts.filter((a) => a.key.startsWith('chat-'));
  const paymentAlerts = alerts.filter((a) => !a.key.startsWith('chat-'));
  const openChat = requests.find((r) => r.id === openChatId) ?? null;
  const tiles: { label: string; count: number; icon: keyof typeof Ionicons.glyphMap; go?: () => void }[] = [
    { label: 'Payment problems', count: paymentAlerts.length, icon: 'card-outline' },
    { label: 'Chat reports', count: chatAlerts.length, icon: 'chatbubble-ellipses-outline' },
    { label: 'Not paid', count: unpaid.length, icon: 'hourglass-outline' },
    { label: 'Cancelling after start', count: requests.filter((r) => r.shareAskedAt && !r.shareSettledAt && !r.cancelledAt).length, icon: 'cut-outline', go: () => navigation.navigate('Cases') },
    { label: 'New businesses', count: pending.length, icon: 'business-outline' },
    { label: 'New listings', count: pendingListings.length, icon: 'pricetag-outline' },
    { label: 'Staff requests', count: pendingSeatRequests.length, icon: 'people-outline' },
    { label: 'Documents to check', count: docsToCheck, icon: 'document-text-outline', go: () => navigation.navigate('Businesses') },
    { label: 'Customer reports', count: reports.length, icon: 'alert-circle-outline' },
    { label: 'Complaints', count: complaints, icon: 'flag-outline', go: () => navigation.navigate('Businesses') },
    { label: 'Unanswered 2+ days', count: unanswered, icon: 'time-outline', go: () => navigation.navigate('Cases') },
  ];
  const totalOpen = tiles.reduce((sum, t) => sum + t.count, 0);

  async function handleListingDecision(id: string, name: string, approve: boolean) {
    if (!approve && !listingReason.trim()) {
      notify('Add a reason', 'Tell the business what needs changing so they can fix it.');
      return;
    }
    const { error } = approve ? await approveListing(id) : await rejectListing(id, listingReason.trim());
    if (error) {
      notify('Could not save', error);
      return;
    }
    setRejectingListingId(null);
    setListingReason('');
    notify(approve ? 'Approved' : 'Not approved', approve ? `${name || 'The listing'} is now live.` : 'The business will see your reason.');
  }

  async function handleSeatDecision(id: string, approve: boolean) {
    const seats = parseInt(seatsById[id] ?? '', 10);
    if (approve && (!seats || seats < 1)) {
      notify('Enter a seat count', 'Say how many seats this business pays for before approving.');
      return;
    }
    const { error } = await reviewEmployeeAccessRequest(id, { approve, seats, note: adminNote.trim() });
    if (error) {
      notify('Could not save', error);
      return;
    }
    setAdminNote('');
    notify(approve ? 'Approved' : 'Rejected', approve ? `They now pay for ${seats} seat${seats === 1 ? '' : 's'}.` : 'The business has been told.');
  }

  function categoryNames(ids: string[]) {
    return ids.map((id) => categories.find((c) => c.id === id)?.name ?? id).join(', ');
  }

  function handleApprove(id: string, name: string) {
    approveAdminApplication(id);
    notify('Approved', `${name} is now live on RockServ.`);
  }

  /** For a trusted business without the usual papers: record the waiver, then approve. */
  async function handleApproveTrusted(id: string, name: string) {
    const { error } = await setVettingWaived(id, true);
    if (error) {
      notify('Could not save', error);
      return;
    }
    handleApprove(id, name);
  }

  async function handleReport(report: JobReport, action: 'uphold' | 'resolve' | 'flag' | 'dismiss') {
    const { error, strikes, suspended } = await resolveReport(report.id, action, reportNote[report.id]);
    if (error) {
      notify('Could not save', error);
      return;
    }
    setReports((prev) => prev.filter((r) => r.id !== report.id));
    notify(
      'Done',
      action === 'uphold'
        ? `Customer refunded. ${report.companyName ?? 'The business'} now has ${strikes ?? 1} strike${strikes === 1 ? '' : 's'}${suspended ? ' and is suspended' : ''}.`
        : action === 'flag'
        ? 'Logged as a complaint on the business. The customer has been told.'
        : 'The customer has been told.'
    );
  }

  async function handleAlert(key: string) {
    const { error } = await closeAdminAlert(key);
    if (error) notify('Could not save', error);
    else setAlerts((prev) => prev.filter((a) => a.key !== key));
  }

  function handleRejectConfirm(id: string, name: string) {
    if (!reason.trim()) return;
    rejectAdminApplication(id, reason.trim());
    notify('Rejected', `${name}'s application was rejected.`);
    setRejectingId(null);
    setReason('');
  }

  return (
    <Screen style={styles.container}>
      <FlatList
        data={pending}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title}>Needs attention</Text>
            <Text style={styles.subtitle}>
              {totalOpen === 0 ? 'All clear. Nothing is waiting on you.' : `${totalOpen} thing${totalOpen === 1 ? '' : 's'} waiting on you`}
            </Text>
            <View style={styles.tiles}>
              {tiles.map((t) => (
                <Pressable
                  key={t.label}
                  onPress={t.go}
                  disabled={!t.go}
                  style={[styles.tile, t.count > 0 && styles.tileHot]}
                >
                  <Ionicons name={t.icon} size={18} color={t.count > 0 ? colors.info : colors.textFaint} />
                  <Text style={[styles.tileCount, t.count === 0 && { color: colors.textFaint }]}>{t.count}</Text>
                  <Text style={styles.tileLabel} numberOfLines={1}>{t.label}</Text>
                </Pressable>
              ))}
            </View>
            {[
              { label: 'Chat reports and blocks', icon: 'chatbubble-ellipses-outline' as const, list: chatAlerts },
              { label: 'Payment problems', icon: 'card-outline' as const, list: paymentAlerts },
            ].filter((group) => group.list.length > 0).map((group) => (
              <View key={group.label} style={styles.seatSection}>
                <SectionLabel>{group.label}</SectionLabel>
                {group.list.map((alert) => (
                  <Card key={alert.key} style={{ marginTop: spacing.sm }}>
                    <View style={styles.reportHead}>
                      <Ionicons name={group.icon} size={18} color={colors.danger} />
                      <Text style={styles.businessName}>{alert.title}</Text>
                    </View>
                    <Text style={styles.contact}>{alert.body}</Text>
                    <Text style={styles.submitted}>{new Date(alert.createdAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
                    <View style={styles.actions}>
                      {group.list === chatAlerts && requests.some((r) => r.id === alert.requestId) && (
                        <View style={{ flex: 1 }}>
                          <Button title="Open chat" variant="outline" onPress={() => setOpenChatId(alert.requestId ?? null)} />
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Button title="Sorted" onPress={() => handleAlert(alert.key)} />
                      </View>
                    </View>
                  </Card>
                ))}
              </View>
            ))}
            {reports.length > 0 && (
              <View style={styles.seatSection}>
                <SectionLabel>Customer reports</SectionLabel>
                {reports.map((report) => (
                  <Card key={report.id} style={{ marginTop: spacing.sm }}>
                    <View style={styles.reportHead}>
                      <Ionicons
                        name={report.kind === 'no_show' ? 'person-remove-outline' : 'alert-circle-outline'}
                        size={18}
                        color={colors.danger}
                      />
                      <Text style={styles.businessName}>
                        {report.kind === 'no_show' ? "Business didn't show up" : report.reason || 'Problem reported'}
                      </Text>
                    </View>
                    <Text style={styles.contact}>
                      Case #{report.caseNumber} · {report.companyName} · reported by {report.customerName}
                      {report.jobValue != null ? ` · £${Number(report.jobValue).toFixed(2)}` : ''}
                    </Text>
                    {report.details ? <Text style={styles.seatRequestNote}>“{report.details}”</Text> : null}
                    <Text style={styles.submitted}>{new Date(report.createdAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
                    <TextInput
                      style={styles.input}
                      value={reportNote[report.id] ?? ''}
                      onChangeText={(t) => setReportNote((n) => ({ ...n, [report.id]: t }))}
                      placeholder="Note back to the customer (optional)"
                      placeholderTextColor={colors.textFaint}
                      selectionColor={colors.primary}
                    />
                    <View style={styles.actions}>
                      {report.kind === 'no_show' ? (
                        <>
                          <View style={{ flex: 1.4 }}>
                            <Button title="Confirm: refund + strike" variant="danger" onPress={() => handleReport(report, 'uphold')} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Button title="Dismiss" variant="secondary" onPress={() => handleReport(report, 'dismiss')} />
                          </View>
                        </>
                      ) : (
                        <>
                          <View style={{ flex: 1 }}>
                            <Button title="Sorted" onPress={() => handleReport(report, 'resolve')} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Button title="Log complaint" variant="outline" onPress={() => handleReport(report, 'flag')} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Button title="Dismiss" variant="secondary" onPress={() => handleReport(report, 'dismiss')} />
                          </View>
                        </>
                      )}
                    </View>
                  </Card>
                ))}
              </View>
            )}

            {unpaid.length > 0 && (
              <View style={styles.seatSection}>
                <SectionLabel>Finished but not paid</SectionLabel>
                <Card style={{ marginTop: spacing.sm }}>
                  {unpaid.map((job, i) => {
                    const days = Math.floor((Date.now() - new Date(job.dueSince).getTime()) / 86400000);
                    return (
                      <View key={job.requestId} style={[styles.unpaidRow, i > 0 && styles.unpaidDivider]}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.contact}>
                            Case #{job.caseNumber} · {job.customerName} → {job.companyName}
                          </Text>
                          <Text style={[styles.submitted, days >= 7 && { color: colors.danger, fontWeight: '700' }]}>
                            {days < 1 ? 'Finished today' : `${days} day${days === 1 ? '' : 's'} late`}
                            {!job.canPay ? ' · business cannot take payments' : days >= 7 ? ' · new requests blocked' : ''}
                          </Text>
                        </View>
                        <Text style={styles.businessName}>£{job.due.toFixed(2)}</Text>
                      </View>
                    );
                  })}
                </Card>
              </View>
            )}

            <Text style={[styles.title, { fontSize: 18, marginTop: spacing.lg }]}>Application queue</Text>
            <Text style={styles.subtitle}>
              {pending.length} application{pending.length === 1 ? '' : 's'} pending
              {pendingSeatRequests.length > 0
                ? ` · ${pendingSeatRequests.length} seat request${pendingSeatRequests.length === 1 ? '' : 's'}`
                : ''}
              {pendingListings.length > 0
                ? ` · ${pendingListings.length} new listing${pendingListings.length === 1 ? '' : 's'}`
                : ''}
            </Text>

            {pendingListings.length > 0 && (
              <View style={styles.seatSection}>
                <SectionLabel>New listings waiting for approval</SectionLabel>
                {pendingListings.map((listing) => {
                  const owner = adminBusinesses.find((b) => b.id === listing.businessId);
                  const isRejectingListing = rejectingListingId === listing.id;
                  return (
                    <Card key={listing.id} style={{ marginTop: spacing.sm }}>
                      <Text style={styles.businessName}>{listing.name || 'Untitled listing'}</Text>
                      <Text style={styles.contact}>by {owner?.businessName ?? 'Unknown business'}</Text>
                      <Text style={styles.meta}>{categoryNames(listing.categoryIds) || 'No categories'}</Text>
                      {listing.tagline ? <Text style={styles.seatRequestNote}>“{listing.tagline}”</Text> : null}
                      <Text style={styles.submitted}>
                        {listing.services.length} service{listing.services.length === 1 ? '' : 's'} · submitted{' '}
                        {new Date(listing.createdAt).toLocaleDateString()}
                      </Text>
                      {isRejectingListing && (
                        <TextInput
                          style={[styles.input, { marginTop: spacing.sm }]}
                          value={listingReason}
                          onChangeText={setListingReason}
                          placeholder="What needs changing?"
                          placeholderTextColor={colors.textFaint}
                          selectionColor={colors.primary}
                        />
                      )}
                      <View style={styles.actions}>
                        {isRejectingListing ? (
                          <>
                            <View style={{ flex: 1 }}>
                              <Button title="Cancel" variant="outline" onPress={() => setRejectingListingId(null)} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Button
                                title="Send"
                                variant="danger"
                                onPress={() => handleListingDecision(listing.id, listing.name, false)}
                              />
                            </View>
                          </>
                        ) : (
                          <>
                            <View style={{ flex: 1 }}>
                              {(() => {
                                const cert = listingCertificateCheck(owner, listing.categoryIds, categories);
                                return (
                                  <Button
                                    title={cert.ok ? 'Approve' : 'Approve anyway'}
                                    variant={cert.ok ? 'accent' : 'outline'}
                                    onPress={() => handleListingDecision(listing.id, listing.name, true)}
                                  />
                                );
                              })()}
                            </View>
                            <View style={{ flex: 1 }}>
                              <Button title="Reject" variant="danger" onPress={() => setRejectingListingId(listing.id)} />
                            </View>
                          </>
                        )}
                      </View>
                    </Card>
                  );
                })}
              </View>
            )}

            {pendingSeatRequests.length > 0 && (
              <View style={styles.seatSection}>
                <SectionLabel>Team seat requests</SectionLabel>
                <Text style={styles.seatNote}>
                  Agree the price with the business first, then type how many seats they pay for in total. A founder's 2
                  free seats are added on top by themselves.
                </Text>
                {pendingSeatRequests.map((request) => (
                  <Card key={request.id} style={{ marginTop: spacing.sm }}>
                    <Text style={styles.businessName}>{request.businessName || 'Unnamed business'}</Text>
                    <Text style={styles.contact}>{request.businessEmail}</Text>
                    {request.note ? <Text style={styles.seatRequestNote}>“{request.note}”</Text> : null}
                    <Text style={styles.submitted}>Asked {new Date(request.createdAt).toLocaleDateString()}</Text>
                    <View style={styles.seatInputRow}>
                      <TextInput
                        style={styles.seatInput}
                        value={seatsById[request.id] ?? ''}
                        onChangeText={(t) => setSeatsById((prev) => ({ ...prev, [request.id]: t.replace(/[^0-9]/g, '') }))}
                        placeholder="Seats"
                        placeholderTextColor={colors.textFaint}
                        selectionColor={colors.primary}
                        keyboardType="number-pad"
                      />
                      <TextInput
                        style={[styles.input, styles.seatNoteInput]}
                        value={adminNote}
                        onChangeText={setAdminNote}
                        placeholder="Note back to them (optional)"
                        placeholderTextColor={colors.textFaint}
                        selectionColor={colors.primary}
                      />
                    </View>
                    <View style={styles.actions}>
                      <View style={{ flex: 1 }}>
                        <Button title="Approve seats" onPress={() => handleSeatDecision(request.id, true)} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button title="Reject" variant="danger" onPress={() => handleSeatDecision(request.id, false)} />
                      </View>
                    </View>
                  </Card>
                ))}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={<EmptyState icon="checkmark-done-outline" title="Queue is clear" subtitle="No pending applications right now." />}
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        renderItem={({ item }) => {
          const isRejecting = rejectingId === item.id;
          return (
            <Card>
              <Text style={styles.businessName}>{item.businessName}</Text>
              <Text style={styles.meta}>{categoryNames(item.categoryIds)}</Text>
              <Text style={styles.submitted}>Submitted {new Date(item.submittedAt).toLocaleDateString()}</Text>
              <Text style={styles.contact}>{item.contactEmail} · {item.contactPhone}</Text>
              {(() => {
                const { checks, ready, waived } = vettingChecks(item, categories);
                return (
                  <View style={styles.checkBox}>
                    {checks.map((c) => (
                      <View key={c.key} style={styles.checkRow}>
                        <Text style={[styles.checkIcon, { color: c.ok ? colors.success : colors.danger }]}>{c.ok ? '✓' : '✕'}</Text>
                        <Text style={styles.checkLabel}>{c.label}</Text>
                        <Text style={styles.checkDetail}>{c.detail}</Text>
                      </View>
                    ))}
                    {/* Certificates are per listing: one missing certificate
                        holds back that listing only. */}
                    {adminListings
                      .filter((l) => l.businessId === item.id)
                      .map((l) => ({ l, cert: listingCertificateCheck(item, l.categoryIds, categories) }))
                      .filter(({ cert }) => cert.needed)
                      .map(({ l, cert }) => (
                        <View key={l.id} style={styles.checkRow}>
                          <Text style={[styles.checkIcon, { color: cert.ok ? colors.success : colors.danger }]}>{cert.ok ? '✓' : '✕'}</Text>
                          <Text style={styles.checkLabel}>{l.name || 'Listing'}: {cert.label}</Text>
                          <Text style={styles.checkDetail}>
                            {cert.detail}
                            {cert.ok ? '' : ' · this listing waits, the others go live'}
                          </Text>
                        </View>
                      ))}
                    <Pressable
                      onPress={() => navigation.navigate('Businesses', { screen: 'BusinessDetail', params: { businessId: item.id } })}
                      hitSlop={6}
                    >
                      <Text style={styles.checkLink}>
                        {waived ? 'Checks waived · ' : ready ? '' : 'Check documents · '}Open business →
                      </Text>
                    </Pressable>
                  </View>
                );
              })()}

              {isRejecting ? (
                <View style={styles.rejectBox}>
                  <SectionLabel>Rejection reason</SectionLabel>
                  <TextInput
                    style={styles.input}
                    value={reason}
                    onChangeText={setReason}
                    placeholder="Explain what needs fixing..."
                    placeholderTextColor={colors.textFaint}
                    selectionColor={colors.primary}
                    multiline
                  />
                  <View style={styles.actions}>
                    <View style={{ flex: 1 }}>
                      <Button title="Cancel" variant="secondary" onPress={() => { setRejectingId(null); setReason(''); }} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button title="Confirm reject" variant="danger" onPress={() => handleRejectConfirm(item.id, item.businessName)} disabled={!reason.trim()} />
                    </View>
                  </View>
                </View>
              ) : (
                (() => {
                  // Approve only once the checks pass, or with Kylan's override
                  // for a trusted business (recorded on the business).
                  const { ready } = vettingChecks(item, categories);
                  return (
                    <View style={styles.actions}>
                      <View style={{ flex: 1.3 }}>
                        {ready ? (
                          <Button title="Approve" onPress={() => handleApprove(item.id, item.businessName)} />
                        ) : (
                          <Button
                            title="Approve anyway (trusted)"
                            variant="outline"
                            onPress={() => handleApproveTrusted(item.id, item.businessName)}
                          />
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button title="Reject" variant="danger" onPress={() => setRejectingId(item.id)} />
                      </View>
                    </View>
                  );
                })()
              )}
            </Card>
          );
        }}
      />
      {openChat && (
        <ChatModal visible onClose={() => setOpenChatId(null)} request={openChat} perspective="business" readOnly />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  unpaidRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  unpaidDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  reportHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkBox: { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.sm + 2, marginTop: spacing.sm, gap: 5 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  checkIcon: { fontSize: 14, fontWeight: '800', width: 16 },
  checkLabel: { fontSize: 13, color: colors.text, fontWeight: '600' },
  checkDetail: { fontSize: 12, color: colors.textMuted },
  checkLink: { fontSize: 12.5, color: colors.primary, fontWeight: '700', marginTop: 4 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  tile: {
    flexGrow: 1,
    flexBasis: 150,
    minWidth: 140,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tileHot: { borderColor: '#BFD3F8', backgroundColor: '#F5F8FF' },
  tileCount: { fontSize: 24, fontWeight: '800', color: colors.text, marginTop: 6 },
  tileLabel: { fontSize: 12.5, color: colors.textMuted, fontWeight: '600', marginTop: 2 },
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  list: { padding: spacing.lg, paddingBottom: spacing.xl * 2, flexGrow: 1 },
  header: { marginBottom: spacing.md },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, letterSpacing: 0.1 },
  subtitle: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  businessName: { fontSize: 16, fontWeight: '700', color: colors.text },
  meta: { fontSize: 12.5, color: colors.primary, fontWeight: '600', marginTop: 2 },
  docNote: { fontSize: 11.5, color: colors.textMuted, marginTop: spacing.sm, fontStyle: 'italic' },
  submitted: { fontSize: 11.5, color: colors.textMuted, marginTop: spacing.sm },
  contact: { fontSize: 12, color: colors.text, marginTop: 4 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  rejectBox: { marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  seatSection: { marginTop: spacing.lg },
  seatNote: { fontSize: 11.5, color: colors.textMuted, marginTop: 4, lineHeight: 16 },
  seatRequestNote: { fontSize: 13, color: colors.text, marginTop: spacing.sm, fontStyle: 'italic', lineHeight: 18 },
  seatInputRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, alignItems: 'flex-start' },
  seatInput: {
    width: 74,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  seatNoteInput: { flex: 1, marginTop: 0, minHeight: 0 },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    fontSize: 13,
    color: colors.text,
    marginTop: 6,
    minHeight: 60,
    textAlignVertical: 'top',
  },
});

