import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Button, Card, Chip, ListingStatusPill, SectionLabel } from '../../components/ui';
import { COMMISSION_FREE_AT_LAUNCH, useApp } from '../../context/AppContext';
import { BusinessDocument, CommissionSummary } from '../../types';
import { listingCertificateCheck, vettingChecks } from '../../lib/vetting';
import { AdminBusinessesStackParamList } from '../../navigation/types';
import { colors, radius, spacing } from '../../theme';
import { notify } from '../../utils/alert';

type Props = NativeStackScreenProps<AdminBusinessesStackParamList, 'BusinessDetail'>;

export default function AdminBusinessDetailScreen({ route, navigation }: Props) {
  const {
    adminBusinesses,
    adminListings,
    approveListing,
    rejectListing,
    categories,
    suspendBusiness,
    reinstateBusiness,
    addComplaintFlag,
    markCommissionPaid,
    documentsForBusiness,
    openDocument,
    setVerificationStatus,
    fetchBusinessCommissionRate,
    setBusinessCommissionRate,
    fetchCommissionSummary,
    setVettingWaived,
    setDocumentExpiry,
    setListingCommissionRate,
    setListingPaused,
    setBusinessFreeUntil,
  } = useApp();
  // Per-listing rate being typed for "Custom", keyed by listing id.
  const [listingRateDraft, setListingRateDraft] = useState<Record<string, string>>({});
  const [freeDraft, setFreeDraft] = useState<string | null>(null);

  async function saveListingRate(listingId: string, percent: string | null) {
    const value = percent == null || percent.trim() === '' ? null : Number(percent) / 100;
    if (value != null && (!Number.isFinite(value) || value < 0 || value > 0.5)) {
      notify('Check the rate', 'Enter a percentage between 0 and 50.');
      return;
    }
    const { error } = await setListingCommissionRate(listingId, value);
    if (error) notify('Not saved', error);
    else {
      setListingRateDraft((d) => {
        const { [listingId]: _gone, ...rest } = d;
        return rest;
      });
      loadSummary();
    }
  }

  async function saveFreeUntil(raw: string | null) {
    if (raw && !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
      notify('Check the date', 'Use the format YYYY-MM-DD, e.g. 2027-02-28.');
      return;
    }
    const { error } = await setBusinessFreeUntil(businessId, raw ? `${raw.trim()}T00:00:00Z` : null);
    if (error) notify('Not saved', error);
    else {
      setFreeDraft(null);
      loadSummary();
    }
  }
  const [summary, setSummary] = useState<CommissionSummary | null>(null);
  const loadSummary = useCallback(() => {
    fetchCommissionSummary(route.params.businessId).then(setSummary);
  }, [fetchCommissionSummary, route.params.businessId]);
  useEffect(loadSummary, [loadSummary]);
  // Typed expiry dates (YYYY-MM-DD), per document, before saving.
  const [expiryDrafts, setExpiryDrafts] = useState<Record<string, string>>({});
  // Which preset is showing: standard (blank), early partner 5%, or custom.
  const [customOpen, setCustomOpen] = useState(false);
  // Percent as typed; '' means the standard 10% (5% over £500).
  const [ratePercent, setRatePercent] = useState('');
  const [rateLoaded, setRateLoaded] = useState<'yes' | 'no-sql' | 'loading'>('loading');
  const preset = ratePercent.trim() === '' ? 'standard' : ratePercent.trim() === '5' ? 'partner' : 'custom';
  useEffect(() => {
    fetchBusinessCommissionRate(route.params.businessId).then((rate) => {
      if (rate === undefined) return setRateLoaded('no-sql');
      setRatePercent(rate == null ? '' : String(Math.round(rate * 1000) / 10));
      setRateLoaded('yes');
    });
  }, [fetchBusinessCommissionRate, route.params.businessId]);

  async function saveRate() {
    const trimmed = ratePercent.trim();
    const value = trimmed === '' ? null : Number(trimmed) / 100;
    if (value != null && (!Number.isFinite(value) || value < 0 || value > 0.5)) {
      notify('Check the rate', 'Enter a percentage between 0 and 50, or leave it blank for the standard rate.');
      return;
    }
    const { error } = await setBusinessCommissionRate(route.params.businessId, value);
    if (!error) loadSummary();
    if (error) notify('Not saved', error);
    else notify('Saved', value == null ? 'This business is on the standard rate.' : `This business now pays ${trimmed}% on new jobs.`);
  }
  const business = adminBusinesses.find((b) => b.id === route.params.businessId);
  const [flagNote, setFlagNote] = useState('');
  const [documents, setDocuments] = useState<BusinessDocument[]>([]);
  const [verifyNote, setVerifyNote] = useState('');
  const businessId = route.params.businessId;
  const theirListings = adminListings.filter((l) => l.businessId === businessId);
  const [rejectingListingId, setRejectingListingId] = useState<string | null>(null);
  const [listingRejectReason, setListingRejectReason] = useState('');

  async function handleApproveListing(id: string, name: string) {
    const { error } = await approveListing(id);
    if (error) {
      notify('Could not approve', error);
      return;
    }
    notify('Approved', `${name || 'The listing'} is now live.`);
  }

  async function handleRejectListing(id: string) {
    if (!listingRejectReason.trim()) {
      notify('Add a reason', 'Tell the business what needs changing so they can fix it.');
      return;
    }
    const { error } = await rejectListing(id, listingRejectReason.trim());
    if (error) {
      notify('Could not save', error);
      return;
    }
    setRejectingListingId(null);
    setListingRejectReason('');
    notify('Not approved', 'The business will see your reason on the listing.');
  }

  const loadDocuments = useCallback(async () => {
    setDocuments(await documentsForBusiness(businessId));
  }, [businessId, documentsForBusiness]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  async function handleOpenDocument(filePath: string) {
    // Private bucket, so this is a link that expires rather than a public URL.
    const url = await openDocument(filePath);
    if (!url) {
      notify('Could not open it', 'The file may have been removed.');
      return;
    }
    Linking.openURL(url);
  }

  async function handleVerify(status: 'verified' | 'rejected') {
    const { error } = await setVerificationStatus(businessId, status, verifyNote.trim());
    if (error) {
      notify('Could not save', error);
      return;
    }
    setVerifyNote('');
    await loadDocuments();
    notify(
      status === 'verified' ? 'Verified' : 'Rejected',
      status === 'verified' ? 'They now carry the verified badge.' : 'They have been told to send replacements.'
    );
  }

  if (!business) return null;

  const categoryNames = business.categoryIds.map((id) => categories.find((c) => c.id === id)?.name ?? id).join(', ');

  function handleAddFlag() {
    if (!flagNote.trim()) return;
    addComplaintFlag(business!.id, flagNote.trim());
    setFlagNote('');
    notify('Flag added', 'The complaint has been logged against this business.');
  }

  function handleSuspend() {
    suspendBusiness(business!.id);
    notify('Business suspended', `${business!.businessName} is now suspended and hidden from customers.`);
  }

  function handleReinstate() {
    reinstateBusiness(business!.id);
    notify('Business reinstated', `${business!.businessName} is active again.`);
  }

  function handleMarkPaid() {
    markCommissionPaid(business!.id);
    notify('Marked as paid', 'Commission balance has been cleared.');
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}>
      <Text style={styles.title}>{business.businessName}</Text>
      <Text style={styles.subtitle}>{categoryNames}</Text>

      <Card style={{ marginTop: spacing.md }}>
        <SectionLabel>Listings</SectionLabel>
        {theirListings.length === 0 ? (
          <Text style={styles.verifyEmpty}>No listings yet.</Text>
        ) : (
          theirListings.map((listing) => (
            <View key={listing.id} style={styles.listingRow}>
              <Pressable
                onPress={() => navigation.navigate('ListingEditor', { listingId: listing.id, businessId })}
                style={styles.listingHeader}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.listingName}>{listing.name || 'Untitled listing'}</Text>
                  <ListingStatusPill status={listing.listingStatus} />
                </View>
                <Text style={styles.listingEdit}>Edit</Text>
              </Pressable>
              {(() => {
                // One line of facts, the certificate check for this listing's
                // trade, and its own rate. Only shown when there is something
                // to say, so a one-listing business stays simple.
                const stats = summary?.listings.find((l) => l.id === listing.id);
                const cert = listingCertificateCheck(business, listing.categoryIds, categories);
                const trades = listing.categoryIds.map((id) => categories.find((c) => c.id === id)?.name ?? id).join(', ');
                const ownRate = stats?.rate ?? null;
                const draft = listingRateDraft[listing.id];
                const mode = draft !== undefined ? 'custom' : ownRate == null ? 'business' : ownRate === 0.05 ? 'partner' : 'custom';
                const businessRateLabel = summary?.rate != null ? `${Math.round(summary.rate * 1000) / 10}%` : '10% / 5%';
                return (
                  <View style={{ gap: 6, marginTop: 6 }}>
                    <Text style={styles.listingMeta}>
                      {trades || 'No trade'}
                      {stats ? ` · ${stats.jobs} job${stats.jobs === 1 ? '' : 's'} · £${stats.jobValue.toFixed(0)}` : ''}
                    </Text>
                    {cert.needed && (
                      <Text style={[styles.listingMeta, { color: cert.ok ? colors.success : colors.danger, fontWeight: '700' }]}>
                        {cert.ok ? '✓' : '✕'} {cert.label}: {cert.detail}
                        {!cert.ok && listing.listingStatus === 'pending' ? ' · this listing waits, the others can go live' : ''}
                      </Text>
                    )}
                    {summary && (theirListings.length > 1 || ownRate != null) && (
                      <View style={styles.chips}>
                        <Chip
                          label={`Business rate ${businessRateLabel}`}
                          selected={mode === 'business'}
                          onPress={() => saveListingRate(listing.id, null)}
                        />
                        <Chip label="5%" selected={mode === 'partner'} onPress={() => saveListingRate(listing.id, '5')} />
                        <Chip
                          label={mode === 'custom' && ownRate != null && draft === undefined ? `Own rate ${Math.round(ownRate * 1000) / 10}%` : 'Custom'}
                          selected={mode === 'custom'}
                          onPress={() => setListingRateDraft((d) => ({ ...d, [listing.id]: ownRate != null ? String(Math.round(ownRate * 1000) / 10) : '' }))}
                        />
                      </View>
                    )}
                    {draft !== undefined && (
                      <View style={styles.expiryRow}>
                        <TextInput
                          style={[styles.input, { flex: 1 }]}
                          value={draft}
                          onChangeText={(t) => setListingRateDraft((d) => ({ ...d, [listing.id]: t }))}
                          placeholder="Rate in %, e.g. 7.5"
                          placeholderTextColor={colors.textFaint}
                          keyboardType="decimal-pad"
                        />
                        <View style={{ width: 90 }}>
                          <Button title="Save" variant="outline" onPress={() => saveListingRate(listing.id, draft)} />
                        </View>
                      </View>
                    )}
                    {(listing.listingStatus === 'approved' || listing.listingStatus === 'paused') && (
                      <Pressable
                        hitSlop={6}
                        onPress={async () => {
                          const { error } = await setListingPaused(listing.id, listing.listingStatus === 'approved');
                          if (error) notify('Not saved', error);
                          else loadSummary();
                        }}
                      >
                        <Text style={styles.listingEdit}>
                          {listing.listingStatus === 'approved' ? 'Pause this listing' : 'Unpause this listing'}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })()}
              {listing.listingStatus === 'rejected' && listing.listingRejectionReason ? (
                <Text style={styles.line}>Reason: {listing.listingRejectionReason}</Text>
              ) : null}
              {listing.listingStatus === 'pending' &&
                (rejectingListingId === listing.id ? (
                  <View>
                    <TextInput
                      style={styles.input}
                      value={listingRejectReason}
                      onChangeText={setListingRejectReason}
                      placeholder="What needs changing?"
                      placeholderTextColor={colors.textFaint}
                      selectionColor={colors.primary}
                    />
                    <View style={styles.actions}>
                      <View style={{ flex: 1 }}>
                        <Button title="Cancel" variant="outline" onPress={() => setRejectingListingId(null)} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button title="Send" variant="danger" onPress={() => handleRejectListing(listing.id)} />
                      </View>
                    </View>
                  </View>
                ) : (
                  <View style={styles.actions}>
                    <View style={{ flex: 1 }}>
                      <Button
                        title={listingCertificateCheck(business, listing.categoryIds, categories).ok ? 'Approve' : 'Approve anyway'}
                        variant={listingCertificateCheck(business, listing.categoryIds, categories).ok ? 'accent' : 'outline'}
                        onPress={() => handleApproveListing(listing.id, listing.name)}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button title="Reject" variant="danger" onPress={() => setRejectingListingId(listing.id)} />
                    </View>
                  </View>
                ))}
            </View>
          ))
        )}
        <View style={{ marginTop: spacing.md }}>
          <Button
            title="Create a listing for them"
            variant="outline"
            onPress={() => navigation.navigate('ListingEditor', { businessId })}
          />
        </View>
      </Card>

      <Card style={{ marginTop: spacing.md }}>
        <SectionLabel>Verification</SectionLabel>
        <Text style={styles.verifyStatus}>
          {business.verificationStatus === 'verified'
            ? '✓ Verified'
            : business.verificationStatus === 'pending'
            ? '● Documents awaiting review'
            : business.verificationStatus === 'rejected'
            ? '✕ Rejected'
            : 'Not verified'}
        </Text>
        {business.verificationNote ? <Text style={styles.line}>{business.verificationNote}</Text> : null}

        {(() => {
          const { checks, ready, waived } = vettingChecks(business, categories);
          return (
            <View style={styles.checkBox}>
              <Text style={styles.checkTitle}>
                {waived ? 'Checks waived by RockServ' : ready ? 'All checks passed' : business.applicationStatus === 'approved' ? 'Checks still missing' : 'Needed before approval'}
              </Text>
              {checks.map((c) => (
                <View key={c.key} style={styles.checkRow}>
                  <Text style={[styles.checkIcon, { color: c.ok ? colors.success : waived ? colors.textFaint : colors.danger }]}>
                    {c.ok ? '✓' : '✕'}
                  </Text>
                  <Text style={styles.checkLabel}>{c.label}</Text>
                  <Text style={styles.checkDetail}>{c.detail}</Text>
                </View>
              ))}
              <View style={styles.waiveRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.checkLabel}>Waive checks for this business</Text>
                  <Text style={styles.hint}>
                    For trusted sole traders without insurance or registration. They won't get the Verified badge.
                  </Text>
                </View>
                <Switch
                  value={waived}
                  onValueChange={async (v) => {
                    const { error } = await setVettingWaived(businessId, v);
                    if (error) notify('Not saved', error);
                  }}
                />
              </View>
            </View>
          );
        })()}

        {documents.length === 0 ? (
          <Text style={styles.verifyEmpty}>Nothing uploaded yet.</Text>
        ) : (
          documents.map((doc) => (
            <View key={doc.id} style={styles.docRowWrap}>
              <Pressable onPress={() => handleOpenDocument(doc.filePath)} style={styles.verifyDocRow}>
                <Text style={styles.verifyDocLink}>
                  {doc.kind.replace(/_/g, ' ')} · {new Date(doc.uploadedAt).toLocaleDateString()} · {doc.status}
                </Text>
              </Pressable>
              {(doc.kind === 'insurance' || doc.kind === 'trade_certificate') && (
                <View style={styles.expiryRow}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={expiryDrafts[doc.id] ?? doc.expiresOn ?? ''}
                    onChangeText={(t) => setExpiryDrafts((d) => ({ ...d, [doc.id]: t }))}
                    placeholder="Expiry date, e.g. 2027-06-30"
                    placeholderTextColor={colors.textFaint}
                  />
                  <View style={{ width: 90 }}>
                    <Button
                      title="Save"
                      variant="outline"
                      onPress={async () => {
                        const raw = (expiryDrafts[doc.id] ?? doc.expiresOn ?? '').trim();
                        if (raw && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
                          notify('Check the date', 'Use the format YYYY-MM-DD, e.g. 2027-06-30.');
                          return;
                        }
                        const { error } = await setDocumentExpiry(doc.id, raw || null);
                        if (error) notify('Not saved', error);
                        else await loadDocuments();
                      }}
                    />
                  </View>
                </View>
              )}
            </View>
          ))
        )}

        <TextInput
          style={styles.input}
          value={verifyNote}
          onChangeText={setVerifyNote}
          placeholder="Note back to them (optional)"
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.primary}
        />
        <View style={styles.actions}>
          <View style={{ flex: 1 }}>
            <Button title="Verify" onPress={() => handleVerify('verified')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Reject" variant="danger" onPress={() => handleVerify('rejected')} />
          </View>
        </View>
      </Card>

      <Card style={{ marginTop: spacing.md }}>
        <SectionLabel>Contact</SectionLabel>
        <Text style={styles.line}>{business.contactEmail}</Text>
        <Text style={styles.line}>{business.contactPhone}</Text>
      </Card>

      <Card style={{ marginTop: spacing.md }}>
        <SectionLabel>Commission</SectionLabel>
        <Text style={styles.line}>Jobs completed: {business.jobsCompleted}</Text>
        {summary ? (
          <>
            <View style={styles.moneyRow}>
              <Text style={styles.moneyLabel}>Card commission collected</Text>
              <Text style={styles.moneyValue}>£{summary.cardCommission.toFixed(2)}</Text>
            </View>
            {summary.owed > 0 && (
              <View style={styles.moneyRow}>
                <Text style={styles.moneyLabel}>Still owed from older jobs</Text>
                <Text style={[styles.moneyValue, { color: colors.pending }]}>£{summary.owed.toFixed(2)}</Text>
              </View>
            )}
          </>
        ) : (
          <>
            <Text style={styles.line}>Commission owed: £{business.commissionOwed.toFixed(2)}</Text>
            <Text style={styles.line}>Commission paid to date: £{business.commissionPaid.toFixed(2)}</Text>
          </>
        )}
        {COMMISSION_FREE_AT_LAUNCH && (
          <Text style={styles.hint}>
            Commission is switched off for everyone at launch. A rate saved here is kept for when it is switched on.
          </Text>
        )}
        {summary && !COMMISSION_FREE_AT_LAUNCH && (
          <>
            <Text style={[styles.line, { marginTop: spacing.md, fontWeight: '700' }]}>Free month</Text>
            <Text style={styles.hint}>
              {summary.freeUntil
                ? `No commission on jobs requested before ${new Date(summary.freeUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}${summary.ownFreeUntil ? '' : ' (the launch date)'}.`
                : 'No free period set. Set the launch offer date under Insights.'}
            </Text>
            <View style={styles.expiryRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={freeDraft ?? (summary.ownFreeUntil ? summary.ownFreeUntil.slice(0, 10) : '')}
                onChangeText={setFreeDraft}
                placeholder="Own date, e.g. 2027-03-15 (blank = launch date)"
                placeholderTextColor={colors.textFaint}
              />
              <View style={{ width: 90 }}>
                <Button title="Save" variant="outline" onPress={() => saveFreeUntil(freeDraft === null ? summary.ownFreeUntil?.slice(0, 10) ?? null : freeDraft.trim() || null)} />
              </View>
            </View>
          </>
        )}
        <Text style={[styles.line, { marginTop: spacing.md, fontWeight: '700' }]}>
          {theirListings.length > 1 ? 'Business rate (listings can override it above)' : 'Their rate'}
        </Text>
        {rateLoaded === 'no-sql' ? (
          <Text style={styles.line}>Could not load their rate. Pull down to refresh.</Text>
        ) : (
          <>
            <Text style={styles.hint}>Applies to jobs completed from now on.</Text>
            <View style={styles.chips}>
              <Chip
                label="Standard 10% / 5%"
                selected={preset === 'standard' && !customOpen}
                onPress={() => {
                  setCustomOpen(false);
                  setRatePercent('');
                }}
              />
              <Chip
                label="Early partner 5%"
                selected={preset === 'partner' && !customOpen}
                onPress={() => {
                  setCustomOpen(false);
                  setRatePercent('5');
                }}
              />
              <Chip label="Custom" selected={customOpen || preset === 'custom'} onPress={() => setCustomOpen(true)} />
            </View>
            {(customOpen || preset === 'custom') && (
              <TextInput
                style={[styles.input, { marginTop: spacing.sm }]}
                value={ratePercent}
                onChangeText={setRatePercent}
                placeholder="Rate in %, e.g. 7.5"
                placeholderTextColor={colors.textFaint}
                keyboardType="decimal-pad"
              />
            )}
            <View style={{ marginTop: spacing.sm }}>
              <Button title="Save rate" onPress={saveRate} />
            </View>
          </>
        )}
        {(summary ? summary.owed : business.commissionOwed) > 0 && (
          <View style={{ marginTop: spacing.sm }}>
            <Button title="Mark as paid" variant="outline" onPress={() => { handleMarkPaid(); setTimeout(loadSummary, 800); }} />
          </View>
        )}
      </Card>

      {business.applicationStatus === 'rejected' && business.rejectionReason ? (
        <Card style={{ marginTop: spacing.md, backgroundColor: colors.dangerBg }}>
          <SectionLabel>Rejection reason</SectionLabel>
          <Text style={styles.line}>{business.rejectionReason}</Text>
        </Card>
      ) : null}

      <Card style={{ marginTop: spacing.md }}>
        <SectionLabel>Complaints / flags</SectionLabel>
        {business.strikes > 0 && (
          <Text style={styles.dangerNote}>
            No-show strikes: {business.strikes} of 3{business.pausedReason === 'strikes' ? ' · suspended' : ''}
          </Text>
        )}
        {business.flags.length === 0 ? (
          <Text style={styles.noFlags}>No complaints logged.</Text>
        ) : (
          business.flags.map((f) => (
            <View key={f.id} style={styles.flagRow}>
              <Text style={styles.flagNote}>{f.note}</Text>
              <Text style={styles.flagDate}>{new Date(f.createdAt).toLocaleDateString()}</Text>
            </View>
          ))
        )}
        <View style={styles.addFlagRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={flagNote}
            onChangeText={setFlagNote}
            placeholder="Log a new complaint..."
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.primary}
          />
          <Button title="Add" onPress={handleAddFlag} />
        </View>
      </Card>

      {business.applicationStatus === 'approved' && !business.closedAt && (
        <View style={{ marginTop: spacing.lg }}>
          {business.businessStatus === 'active' ? (
            <Button title="Suspend business" variant="danger" onPress={handleSuspend} />
          ) : (
            <Button title="Reinstate business" onPress={handleReinstate} />
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  listingRow: { paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.surfaceAlt },
  listingHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  listingName: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 4 },
  listingEdit: { color: colors.info, fontWeight: '700', fontSize: 14 },
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, letterSpacing: 0.1 },
  subtitle: { fontSize: 13, color: colors.primary, fontWeight: '600', marginTop: 4 },
  line: { fontSize: 14, color: colors.text, marginTop: spacing.sm },
  verifyStatus: { fontSize: 14.5, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  verifyEmpty: { fontSize: 12.5, color: colors.textMuted, marginTop: spacing.sm, fontStyle: 'italic' },
  verifyDocRow: { paddingVertical: 6 },
  verifyDocLink: { fontSize: 13.5, color: colors.primary, fontWeight: '600', textTransform: 'capitalize' },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  docRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: spacing.sm },
  docLabel: { fontSize: 13.5, color: colors.text, flex: 1 },
  docExpiry: { fontSize: 11.5, color: colors.textMuted },
  docExpiryWarning: { color: colors.danger, fontWeight: '700' },
  dangerNote: { fontSize: 12.5, color: colors.danger, fontWeight: '600', marginTop: spacing.sm },
  warnNote: { fontSize: 12.5, color: colors.pending, fontWeight: '600', marginTop: spacing.sm },
  listingMeta: { fontSize: 12.5, color: colors.textMuted },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: 2, lineHeight: 17 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  moneyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 6,
  },
  moneyLabel: { fontSize: 13.5, color: colors.text },
  moneyValue: { fontSize: 13.5, color: colors.text, fontWeight: '800' },
  checkBox: { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.sm, gap: 6 },
  checkTitle: { fontSize: 13, fontWeight: '800', color: colors.text },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  checkIcon: { fontSize: 14, fontWeight: '800', width: 16 },
  checkLabel: { fontSize: 13.5, color: colors.text, fontWeight: '600' },
  checkDetail: { fontSize: 12.5, color: colors.textMuted },
  waiveRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  docRowWrap: { paddingVertical: 4 },
  expiryRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  noFlags: { fontSize: 13, color: colors.textMuted, marginTop: spacing.sm },
  flagRow: { marginTop: spacing.sm, paddingBottom: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  flagNote: { fontSize: 13.5, color: colors.text },
  flagDate: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  addFlagRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, alignItems: 'center' },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    fontSize: 13,
    color: colors.text,
  },
});

