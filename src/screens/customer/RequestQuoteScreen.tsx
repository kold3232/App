import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Button, Card, Chip, SectionLabel, Select } from '../../components/ui';
import { ClosedNote } from '../../components/ClosedNote';
import { SignUpSheet } from '../../components/SignUpSheet';
import { Calendar } from '../../components/Calendar';
import { useApp } from '../../context/AppContext';
import { GIBRALTAR_AREAS } from '../../data/areas';
import { BrowseStackParamList } from '../../navigation/types';
import { colors, radius, spacing } from '../../theme';
import { notify } from '../../utils/alert';
import { useOpenState } from '../../utils/openingHours';
import { blockedMessageFor } from '../../utils/contactFilter';
import { useFormWidth } from '../../lib/layout';

type Props = NativeStackScreenProps<BrowseStackParamList, 'RequestQuote'>;

const TIME_OPTIONS = ['09:00', '11:30', '14:00', '16:30'];

export default function RequestQuoteScreen({ route, navigation }: Props) {
  const formWidth = useFormWidth();
  const { addRequest, categories, customerProfile, businessListings, requests } = useApp();
  const company = businessListings.find((c) => c.id === route.params.companyId);

  // Sending a job that went unanswered to somebody else. Describing the same
  // leak twice is the kind of thing that makes people give up, so the form
  // starts from what they already wrote.
  const reusing = route.params.prefillFromRequestId
    ? requests.find((r) => r.id === route.params.prefillFromRequestId)
    : undefined;

  const state = useOpenState(company?.openingHours);
  const [customerName, setCustomerName] = useState(customerProfile?.name ?? '');
  const [phone, setPhone] = useState(customerProfile?.phone ?? '');
  const [useSavedAddress, setUseSavedAddress] = useState(!!customerProfile?.address);
  const [address, setAddress] = useState('');
  const [area, setArea] = useState<string | null>(reusing?.area || null);
  const [isBusinessCustomer, setIsBusinessCustomer] = useState(!!reusing?.isBusinessCustomer);
  const [companyName, setCompanyName] = useState(reusing?.contact?.companyName ?? '');
  const [jobDetails, setJobDetails] = useState(reusing?.jobDetails ?? '');
  const [preferredIsoDate, setPreferredIsoDate] = useState<string | null>(null);
  const [preferredTime, setPreferredTime] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Up to two more businesses in the same trade get the same request, so the
  // customer is not left waiting on one reply.
  const [extraIds, setExtraIds] = useState<string[]>([]);
  // Guests browse freely and only make an account when they send something.
  const [showSignUp, setShowSignUp] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState(false);

  useEffect(() => {
    if (pendingSubmit && customerProfile) {
      setPendingSubmit(false);
      setShowSignUp(false);
      handleSubmit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSubmit, customerProfile]);

  if (!company) return null;

  const similar = businessListings
    .filter(
      (b) =>
        b.id !== company.id &&
        // Other businesses only: a second listing of the same business is
        // not a second opinion.
        b.businessId !== company.businessId &&
        !b.id.startsWith('demo-') &&
        b.categoryIds.some((id) => company.categoryIds.includes(id))
    )
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
    .slice(0, 4);

  function toggleExtra(id: string) {
    setExtraIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 2 ? prev : [...prev, id]
    );
  }

  const categoryName = categories.find((c) => c.id === company.categoryIds[0])?.name ?? '';
  const resolvedAddress = useSavedAddress && customerProfile?.address ? customerProfile.address : address.trim();
  const canSubmit =
    customerName.trim().length > 0 &&
    phone.trim().length > 0 &&
    resolvedAddress.length > 0 &&
    !!area &&
    (!isBusinessCustomer || companyName.trim().length > 0) &&
    jobDetails.trim().length > 0;

  function selectDate(isoDate: string) {
    setPreferredIsoDate(isoDate);
    setPreferredTime(null);
  }

  function clearPreference() {
    setPreferredIsoDate(null);
    setPreferredTime(null);
  }

  async function handleSubmit() {
    if (!customerProfile) {
      setPendingSubmit(true);
      setShowSignUp(true);
      return;
    }
    // The description opens the chat thread, so it carries the same rule as a
    // message — and the database rejects it either way. Catching it here
    // explains why instead of failing the whole request.
    const blocked = blockedMessageFor(jobDetails);
    if (blocked) {
      notify('Keep it in the app', blocked);
      return;
    }
    const dateLabel = preferredIsoDate
      ? new Date(preferredIsoDate).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
      : '';
    const preferredDate = dateLabel && preferredTime ? `${dateLabel} · ${preferredTime}` : '';
    // Also send it as a real timestamp so the business can confirm it in one
    // tap — the label above has no year in it.
    let preferredFor: string | undefined;
    if (preferredIsoDate && preferredTime) {
      const [y, mo, d] = preferredIsoDate.split('-').map(Number);
      const [h, mi] = preferredTime.split(':').map(Number);
      preferredFor = new Date(y, mo - 1, d, h, mi, 0, 0).toISOString();
    }
    setSubmitting(true);
    const targets = [company!, ...similar.filter((b) => extraIds.includes(b.id))];
    const sent: { id?: string; error?: string }[] = [];
    for (const target of targets) {
    sent.push(await addRequest({
      companyId: target.id,
      companyName: target.name,
      categoryName,
      type: 'quote',
      area: area ?? '',
      isBusinessCustomer,
      jobDetails: jobDetails.trim(),
      preferredDate,
      preferredFor,
      scheduledSlot: '',
      status: 'pending',
      contact: {
        name: customerName.trim(),
        companyName: isBusinessCustomer ? companyName.trim() : undefined,
        phone: phone.trim(),
        address: resolvedAddress,
      },
    }));
    }
    setSubmitting(false);
    const { id, error } = sent[0];
    if (!id) {
      notify('Could not send request', error ?? 'Something went wrong sending your request. Please try again.');
      return;
    }
    navigation.popToTop();
    (navigation as any).getParent()?.navigate('MyRequests', { openRequestId: id });
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={[{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }, formWidth]}
      >
        <Text style={styles.title}>Request a quote</Text>
        <Text style={styles.subtitle}>Sending to {company.name}</Text>

        {reusing && (
          <Text style={styles.reusingNote}>
            Filled in from the job you sent {reusing.companyName}. Change anything that needs changing.
          </Text>
        )}

        {state?.open === false && (
          <ClosedNote title={state.next ? `Closed now, opens ${state.next}.` : 'Closed for now.'} style={{ marginBottom: spacing.md }}>
            {state.next ? "You can send this now, but don't expect a reply before then." : 'You can send this now, but a reply may take a while.'}
          </ClosedNote>
        )}

        <View style={styles.privacyNote}>
          <Text style={styles.privacyNoteText}>
            🔒 {company.name} will see your job description and your general area. Your phone number and exact
            address are only shared once you accept their quote in the app.
          </Text>
        </View>

        <Card>
          <View style={styles.field}>
            <SectionLabel>Your name</SectionLabel>
            <TextInput
              style={styles.input}
              value={customerName}
              onChangeText={setCustomerName}
              placeholder="e.g. John Smith"
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.primary}
            />
          </View>

          <View style={[styles.field, styles.fieldBorder]}>
            <SectionLabel>Phone number</SectionLabel>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="+350 5400 0000"
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.primary}
              keyboardType="phone-pad"
            />
          </View>

          <View style={[styles.field, styles.fieldBorder]}>
            <SectionLabel>Your address</SectionLabel>
            {customerProfile?.address ? (
              <>
                <View style={styles.addressChipRow}>
                  <Chip label="Use saved address" selected={useSavedAddress} onPress={() => setUseSavedAddress(true)} />
                  <Chip label="Different address" selected={!useSavedAddress} onPress={() => setUseSavedAddress(false)} />
                </View>
                {useSavedAddress ? (
                  <Text style={styles.savedAddressText}>{customerProfile.address}</Text>
                ) : (
                  <TextInput
                    style={[styles.input, { marginTop: spacing.sm }]}
                    value={address}
                    onChangeText={setAddress}
                    placeholder="Street, block, floor, flat number..."
                    placeholderTextColor={colors.textFaint}
                    selectionColor={colors.primary}
                  />
                )}
              </>
            ) : (
              <TextInput
                style={styles.input}
                value={address}
                onChangeText={setAddress}
                placeholder="Street, block, floor, flat number..."
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.primary}
              />
            )}
          </View>

          <View style={[styles.field, styles.fieldBorder]}>
            <View style={styles.toggleRow}>
              <View style={{ flex: 1 }}>
                <SectionLabel>Booking for a company?</SectionLabel>
                <Text style={styles.fieldHint}>Adds the company name to the job for invoicing.</Text>
              </View>
              <Switch
                value={isBusinessCustomer}
                onValueChange={setIsBusinessCustomer}
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>
            {isBusinessCustomer && (
              <TextInput
                style={[styles.input, { marginTop: spacing.sm }]}
                value={companyName}
                onChangeText={setCompanyName}
                placeholder="Company name"
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.primary}
              />
            )}
          </View>

          <View style={[styles.field, styles.fieldBorder]}>
            <SectionLabel>Which area is this in?</SectionLabel>
            <Text style={styles.fieldHint}>
              This is all {company.name} sees until you accept their quote.
            </Text>
            <Select
              value={area}
              options={GIBRALTAR_AREAS}
              onSelect={setArea}
              placeholder="Choose an area"
              title="Which area is it in?"
            />
          </View>

          <View style={[styles.field, styles.fieldBorder]}>
            <SectionLabel>What do you need done?</SectionLabel>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={jobDetails}
              onChangeText={setJobDetails}
              placeholder="Describe the job — this is the first thing they'll read"
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.primary}
              multiline
              numberOfLines={4}
            />
          </View>
        </Card>

        <Card style={{ marginTop: spacing.md }}>
          <View style={styles.prefHeader}>
            <SectionLabel>Preferred date (optional)</SectionLabel>
            {(preferredIsoDate || preferredTime) && (
              <Text style={styles.clearLink} onPress={clearPreference}>
                Clear
              </Text>
            )}
          </View>
          <View style={{ marginTop: spacing.sm }}>
            <Calendar selectedDate={preferredIsoDate} onSelectDate={selectDate} />
          </View>
          {preferredIsoDate && (
            <View style={styles.chipWrap}>
              {TIME_OPTIONS.map((time) => (
                <Chip key={time} label={time} selected={preferredTime === time} onPress={() => setPreferredTime(time)} />
              ))}
            </View>
          )}
        </Card>

        {similar.length > 0 && (
          <Card style={{ marginTop: spacing.md }}>
            <SectionLabel>Get more quotes (optional)</SectionLabel>
            <Text style={styles.extraHint}>
              Send the same request to up to 2 more {categoryName ? categoryName.toLowerCase() : 'businesses'} and pick
              the best reply.
            </Text>
            <View style={styles.chipWrap}>
              {similar.map((b) => (
                <Chip key={b.id} label={b.name} selected={extraIds.includes(b.id)} onPress={() => toggleExtra(b.id)} />
              ))}
            </View>
          </Card>
        )}

        <View style={{ height: spacing.lg }} />
        <Button
          title={extraIds.length > 0 ? `Send to ${extraIds.length + 1} businesses` : 'Send request'}
          onPress={handleSubmit}
          disabled={!canSubmit}
          loading={submitting}
        />
        <SignUpSheet
          visible={showSignUp && !customerProfile}
          onClose={() => {
            setShowSignUp(false);
            setPendingSubmit(false);
          }}
          intro="Create a free account to send your request. Your details are only shared with a business once you accept their quote."
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  extraHint: { fontSize: 13, color: colors.textMuted, marginTop: 4, lineHeight: 18 },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, letterSpacing: 0.1 },
  subtitle: { fontSize: 13, color: colors.textMuted, marginTop: 4, marginBottom: spacing.md },
  reusingNote: {
    fontSize: 12.5,
    color: colors.primary,
    fontWeight: '600',
    lineHeight: 18,
    marginTop: -spacing.xs,
    marginBottom: spacing.md,
  },
  field: { paddingVertical: spacing.sm },
  fieldBorder: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: 2 },
  input: {
    fontSize: 15,
    color: colors.text,
    marginTop: 6,
    padding: 0,
  },
  multiline: { minHeight: 70, textAlignVertical: 'top' },
  fieldHint: { fontSize: 12, color: colors.textMuted, marginTop: 4, lineHeight: 17 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  privacyNote: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  privacyNoteText: { fontSize: 12.5, color: colors.textMuted, lineHeight: 18 },
  addressChipRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 },
  savedAddressText: { fontSize: 14.5, color: colors.text, marginTop: spacing.xs, lineHeight: 20 },
  prefHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clearLink: { fontSize: 12, fontWeight: '700', color: colors.primary },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.md },
});
