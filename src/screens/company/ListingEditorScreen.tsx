import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PriceBox } from '../../components/PriceBox';
import { Button, Card, Chip, SectionLabel } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { CompanyProfile, GalleryImage } from '../../types';
import { ListingEditorParams } from '../../navigation/types';
import { blockedMessageFor } from '../../utils/contactFilter';
import { colors, radius, shadow, spacing } from '../../theme';
import { confirmAction, notify } from '../../utils/alert';
import { ON_REQUEST, readPrice, typePrice } from '../../utils/servicePrice';

// The same editor runs in the business app and in the admin panel, so it only
// assumes a stack that has a ListingEditor route.
type Props = NativeStackScreenProps<{ ListingEditor: ListingEditorParams | undefined }, 'ListingEditor'>;

const WEEKDAYS = [
  { iso: 1, label: 'Mon' },
  { iso: 2, label: 'Tue' },
  { iso: 3, label: 'Wed' },
  { iso: 4, label: 'Thu' },
  { iso: 5, label: 'Fri' },
  { iso: 6, label: 'Sat' },
  { iso: 7, label: 'Sun' },
];
const DEFAULT_DAYS = [1, 2, 3, 4, 5];
// Minutes from midnight, on the hour, 07:00 to 21:00.
const HOURS = Array.from({ length: 15 }, (_, i) => (7 + i) * 60);
const SLOT_LENGTHS = [15, 30, 45, 60, 90, 120];

function minuteLabel(minute: number) {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Plain-English summary so a business can sanity-check what customers will be
// offered without doing the arithmetic themselves.
function describeBooking(profile: { bookingDays?: number[]; bookingStartMinute?: number; bookingEndMinute?: number; bookingSlotMinutes?: number }) {
  const days = profile.bookingDays ?? DEFAULT_DAYS;
  if (days.length === 0) return 'Pick at least one day, or customers will see no slots at all.';
  const start = profile.bookingStartMinute ?? 540;
  const end = profile.bookingEndMinute ?? 1020;
  const step = profile.bookingSlotMinutes ?? 60;
  const perDay = Math.max(0, Math.floor((end - start) / step));
  const names = WEEKDAYS.filter((d) => days.includes(d.iso)).map((d) => d.label).join(', ');
  return `Customers will see ${perDay} slot${perDay === 1 ? '' : 's'} a day on ${names}, ${minuteLabel(start)} to ${minuteLabel(end)}.`;
}

function blankProfile(defaultPhone: string): Omit<CompanyProfile, 'id'> {
  return {
    name: '',
    categoryIds: [],
    tagline: '',
    description: '',
    phone: defaultPhone,
    services: [],
  };
}

/** The listing as it is now, except for the fields changed on this screen since it was last loaded. */
function keepTyped<T extends object>(typed: T, before: T, now: T): T {
  const result = { ...now };
  for (const key of Object.keys(typed) as (keyof T)[]) {
    if (JSON.stringify(typed[key]) !== JSON.stringify(before[key])) result[key] = typed[key];
  }
  return result;
}

async function pickImage() {
  if (Platform.OS !== 'web') {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      notify('Photo access needed', 'Please allow photo library access to upload a picture.');
      return null;
    }
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    quality: 0.6,
    allowsEditing: true,
  });
  if (result.canceled || !result.assets?.[0]?.uri) return null;
  return result.assets[0].uri;
}

export default function ListingEditorScreen({ route, navigation }: Props) {
  const listingId = route.params?.listingId;
  // Set when an admin is building or editing a business's listing.
  const adminBusinessId = route.params?.businessId;
  const isAdminEdit = !!adminBusinessId;
  const {
    myListings,
    adminListings,
    adminBusinesses,
    adminCreateListing,
    createListing,
    updateListing,
    deleteListing,
    categories,
    proposeCategory,
    myProposedCategories,
    businessAccount,
    uploadCoverPhoto,
    fetchGalleryImages,
    addGalleryImage,
    removeGalleryImage,
    instantBookingOn,
  } = useApp();
  const existing = listingId
    ? (isAdminEdit ? adminListings : myListings).find((l) => l.id === listingId)
    : undefined;
  const defaultPhone = isAdminEdit
    ? adminBusinesses.find((b) => b.id === adminBusinessId)?.contactPhone ?? ''
    : businessAccount?.phone ?? '';
  const [profile, setProfile] = useState<Omit<CompanyProfile, 'id'>>(existing ?? blankProfile(defaultPhone));
  const [newServiceName, setNewServiceName] = useState('');
  const [newServicePrice, setNewServicePrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [galleryUploading, setGalleryUploading] = useState(false);
  const [proposedName, setProposedName] = useState('');
  const [proposing, setProposing] = useState(false);

  async function handleProposeCategory() {
    setProposing(true);
    const { error } = await proposeCategory(proposedName);
    setProposing(false);
    if (error) {
      notify('Could not suggest that', error);
      return;
    }
    setProposedName('');
    notify('Suggestion sent', 'An admin will review it. You’ll see it here once it’s approved.');
  }

  // The listing is loaded again after a photo upload, and whenever the app
  // refreshes. What has been typed and not saved yet has to survive that.
  const loaded = useRef(existing);
  useEffect(() => {
    if (!existing) return;
    const before = loaded.current;
    loaded.current = existing;
    setProfile((typed) => (before ? keepTyped(typed, before, existing) : existing));
  }, [existing]);

  useEffect(() => {
    if (!listingId) return;
    fetchGalleryImages(listingId).then(setGallery);
  }, [listingId, fetchGalleryImages]);

  async function handleChangeCoverPhoto() {
    if (!listingId) return;
    const uri = await pickImage();
    if (!uri) return;
    setCoverUploading(true);
    const { error } = await uploadCoverPhoto(listingId, uri);
    setCoverUploading(false);
    if (error) notify('Could not upload cover photo', error);
  }

  async function handleAddGalleryImage() {
    if (!listingId) return;
    const uri = await pickImage();
    if (!uri) return;
    setGalleryUploading(true);
    const { error } = await addGalleryImage(listingId, uri);
    setGalleryUploading(false);
    if (error) {
      notify('Could not upload photo', error);
      return;
    }
    setGallery(await fetchGalleryImages(listingId));
  }

  async function handleRemoveGalleryImage(imageId: string) {
    setGallery((prev) => prev.filter((g) => g.id !== imageId));
    await removeGalleryImage(imageId);
  }

  function toggleCategory(id: string) {
    setProfile((p) => ({
      ...p,
      categoryIds: p.categoryIds.includes(id) ? p.categoryIds.filter((c) => c !== id) : [...p.categoryIds, id],
    }));
  }

  function addService() {
    const trimmed = newServiceName.trim();
    if (!trimmed) return;
    const priceFrom = readPrice(newServicePrice);
    if (priceFrom === undefined) {
      notify('Check the price', 'Use digits only, like 45 or 12.50, or leave it blank.');
      return;
    }
    setProfile((p) => ({ ...p, services: [...p.services, { name: trimmed, priceFrom }] }));
    setNewServiceName('');
    setNewServicePrice('');
  }

  function describeService(index: number, description: string) {
    setProfile((p) => ({ ...p, services: p.services.map((s, i) => (i === index ? { ...s, description } : s)) }));
  }

  function priceService(index: number, priceFrom: number | null) {
    setProfile((p) => ({ ...p, services: p.services.map((s, i) => (i === index ? { ...s, priceFrom } : s)) }));
  }

  function removeService(index: number) {
    setProfile((p) => ({ ...p, services: p.services.filter((_, i) => i !== index) }));
  }

  async function handleSave() {
    if (!profile.name.trim()) {
      notify('Name required', 'Give this listing a name so customers know who they’re booking.');
      return;
    }
    for (const s of profile.services) {
      if (Number.isNaN(s.priceFrom)) {
        notify(`Check the price of "${s.name}"`, 'Use digits only, like 45 or 12.50, or leave it blank.');
        return;
      }
      // Same rule as the chat: no phone numbers, emails or cash deals.
      const blocked = s.description ? blockedMessageFor(s.description) : null;
      if (blocked) {
        notify(`Check "${s.name}"`, blocked);
        return;
      }
    }
    setSaving(true);
    if (listingId) {
      const { error } = await updateListing(listingId, profile);
      setSaving(false);
      if (error) {
        notify('Could not save', error);
        return;
      }
      notify('Saved', isAdminEdit ? 'The listing has been updated.' : 'Your listing has been updated.');
    } else {
      const { error, id } = isAdminEdit
        ? await adminCreateListing(adminBusinessId!, profile)
        : await createListing(profile);
      setSaving(false);
      if (error || !id) {
        notify('Could not create listing', error ?? 'Something went wrong.');
        return;
      }
      notify(
        isAdminEdit ? 'Listing created' : 'Sent for approval',
        isAdminEdit
          ? 'It is live for this business. Add a cover photo and gallery next.'
          : 'RockServ will check your new listing before customers can see it. You can add a cover photo and gallery in the meantime.'
      );
      navigation.replace('ListingEditor', { listingId: id, businessId: adminBusinessId });
    }
  }

  function handleDelete() {
    if (!listingId) return;
    confirmAction(
      'Delete listing',
      `This removes "${profile.name || 'this listing'}" and its photos for good. Past jobs and payments stay on record. You can’t delete it while a job is still open.`,
      'Delete',
      async () => {
        setDeleting(true);
        const { error } = await deleteListing(listingId);
        setDeleting(false);
        if (error) {
          notify('Could not delete', error);
          return;
        }
        navigation.goBack();
      }
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'android' ? 'height' : undefined}>
      {/* iOS: the ScrollView itself makes room for the keyboard, so the "Add"
          button next to the service fields scrolls into view instead of
          sitting under it. keyboardShouldPersistTaps lets that first tap on
          "Add" register while the keyboard is still open. */}
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>{listingId ? 'Edit listing' : 'New listing'}</Text>
        <Text style={styles.subtitle}>This is what customers see when they view this listing.</Text>

        {existing?.listingStatus === 'pending' && (
          <View style={[styles.statusBanner, { backgroundColor: colors.pendingBg }]}>
            <Text style={[styles.statusBannerText, { color: colors.pending }]}>
              Waiting for RockServ to approve it. Customers can't see it yet.
            </Text>
          </View>
        )}
        {existing?.listingStatus === 'rejected' && (
          <View style={[styles.statusBanner, { backgroundColor: colors.dangerBg }]}>
            <Text style={[styles.statusBannerText, { color: colors.danger }]}>
              Not approved{existing.listingRejectionReason ? `: ${existing.listingRejectionReason}` : '.'}
              {isAdminEdit ? '' : ' Make the changes and save to send it back for approval.'}
            </Text>
          </View>
        )}

        {listingId ? (
          <>
            <SectionLabel>Cover photo / logo</SectionLabel>
            <Pressable onPress={handleChangeCoverPhoto} disabled={coverUploading}>
              {profile.coverPhotoUrl ? (
                <Image source={{ uri: profile.coverPhotoUrl }} style={styles.coverPreview} resizeMode="cover" />
              ) : (
                <View style={[styles.coverPreview, styles.coverPlaceholder]}>
                  <Ionicons name="image-outline" size={28} color={colors.textFaint} />
                  <Text style={styles.coverPlaceholderText}>No cover photo yet</Text>
                </View>
              )}
            </Pressable>
            <View style={{ marginTop: spacing.sm, marginBottom: spacing.md }}>
              <Button
                title={profile.coverPhotoUrl ? 'Change cover photo' : 'Upload cover photo'}
                variant="outline"
                onPress={handleChangeCoverPhoto}
                loading={coverUploading}
              />
            </View>
          </>
        ) : (
          <Card style={{ marginTop: spacing.md, marginBottom: spacing.md }}>
            <Text style={styles.upsellText}>Save this listing first to add a cover photo and gallery.</Text>
          </Card>
        )}

        <SectionLabel>Listing name</SectionLabel>
        <TextInput
          style={styles.input}
          value={profile.name}
          onChangeText={(v) => setProfile((p) => ({ ...p, name: v }))}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.primary}
        />

        <SectionLabel>Tagline</SectionLabel>
        <TextInput
          style={styles.input}
          value={profile.tagline}
          onChangeText={(v) => setProfile((p) => ({ ...p, tagline: v }))}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.primary}
        />

        <SectionLabel>Description</SectionLabel>
        <TextInput
          style={[styles.input, styles.multiline]}
          value={profile.description}
          onChangeText={(v) => setProfile((p) => ({ ...p, description: v }))}
          multiline
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.primary}
        />

        <SectionLabel>Categories</SectionLabel>
        <View style={styles.chipWrap}>
          {categories.map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              selected={profile.categoryIds.includes(c.id)}
              onPress={() => toggleCategory(c.id)}
            />
          ))}
        </View>

        {/* Suggesting a new trade is for businesses; admins manage categories in their own tab. */}
        {!isAdminEdit && (
          <View style={styles.suggestBox}>
            <Text style={styles.suggestHeading}>Can’t find your trade?</Text>
            <Text style={styles.suggestBody}>
              Suggest it and we’ll review it. Once approved it appears under “Other” for customers to browse.
            </Text>
            <View style={styles.suggestRow}>
              <TextInput
                style={styles.suggestInput}
                value={proposedName}
                onChangeText={setProposedName}
                placeholder="e.g. Pool maintenance"
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.primary}
              />
              <Button title="Suggest" onPress={handleProposeCategory} loading={proposing} />
            </View>
            {myProposedCategories.length > 0 && (
              <View style={styles.proposalList}>
                {myProposedCategories.map((p) => (
                  <View key={p.id} style={styles.proposalRow}>
                    <Ionicons
                      name={
                        p.status === 'approved'
                          ? 'checkmark-circle'
                          : p.status === 'rejected'
                          ? 'close-circle'
                          : 'time-outline'
                      }
                      size={15}
                      color={
                        p.status === 'approved'
                          ? colors.success
                          : p.status === 'rejected'
                          ? colors.textFaint
                          : colors.pending
                      }
                    />
                    <Text style={styles.proposalName}>{p.name}</Text>
                    <Text style={styles.proposalStatus}>
                      {p.status === 'approved' ? 'Approved' : p.status === 'rejected' ? 'Not approved' : 'Awaiting review'}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        <SectionLabel>Availability indicator</SectionLabel>
        <Card style={styles.availabilityCard}>
          <View style={styles.availabilityRow}>
            <Text style={styles.availabilityLabel}>Show "Available now" to customers</Text>
            <Switch
              value={!!profile.availableNow}
              onValueChange={(v) => setProfile((p) => ({ ...p, availableNow: v }))}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>
        </Card>

        {instantBookingOn && (
          <>
            <SectionLabel>Instant booking</SectionLabel>
            <Card style={styles.availabilityCard}>
              <View style={styles.availabilityRow}>
                <Text style={styles.availabilityLabel}>Let customers book an open slot themselves</Text>
                <Switch
                  value={!!profile.liveBookingEnabled}
                  onValueChange={(v) => setProfile((p) => ({ ...p, liveBookingEnabled: v }))}
                  trackColor={{ false: colors.border, true: colors.primary }}
                />
              </View>
              <Text style={styles.availabilityHint}>
                Off by default. Leave it off if you price a job before committing to a time — customers ask for a slot
                and you confirm it. Turn it on for fixed-length work like a standard clean, where the time is the only
                thing to agree.
              </Text>

              {profile.liveBookingEnabled && (
                <View style={styles.bookingBox}>
                  <Text style={styles.bookingLabel}>Days you work</Text>
                  <View style={styles.chipWrap}>
                    {WEEKDAYS.map((day) => {
                      const days = profile.bookingDays ?? DEFAULT_DAYS;
                      const on = days.includes(day.iso);
                      return (
                        <Chip
                          key={day.iso}
                          label={day.label}
                          selected={on}
                          onPress={() =>
                            setProfile((p) => {
                              const current = p.bookingDays ?? DEFAULT_DAYS;
                              const next = on ? current.filter((d) => d !== day.iso) : [...current, day.iso].sort();
                              return { ...p, bookingDays: next };
                            })
                          }
                        />
                      );
                    })}
                  </View>

                  <Text style={styles.bookingLabel}>First slot starts</Text>
                  <View style={styles.chipWrap}>
                    {HOURS.map((minute) => (
                      <Chip
                        key={`from-${minute}`}
                        label={minuteLabel(minute)}
                        selected={(profile.bookingStartMinute ?? 540) === minute}
                        onPress={() => setProfile((p) => ({ ...p, bookingStartMinute: minute }))}
                      />
                    ))}
                  </View>

                  <Text style={styles.bookingLabel}>Last slot ends by</Text>
                  <View style={styles.chipWrap}>
                    {HOURS.filter((m) => m > (profile.bookingStartMinute ?? 540)).map((minute) => (
                      <Chip
                        key={`to-${minute}`}
                        label={minuteLabel(minute)}
                        selected={(profile.bookingEndMinute ?? 1020) === minute}
                        onPress={() => setProfile((p) => ({ ...p, bookingEndMinute: minute }))}
                      />
                    ))}
                  </View>

                  <Text style={styles.bookingLabel}>How long is each slot</Text>
                  <View style={styles.chipWrap}>
                    {SLOT_LENGTHS.map((mins) => (
                      <Chip
                        key={mins}
                        label={mins >= 60 ? `${mins / 60} hour${mins === 60 ? '' : 's'}` : `${mins} min`}
                        selected={(profile.bookingSlotMinutes ?? 60) === mins}
                        onPress={() => setProfile((p) => ({ ...p, bookingSlotMinutes: mins }))}
                      />
                    ))}
                  </View>

                  <Text style={styles.availabilityHint}>
                    {describeBooking(profile)} Anything already in your calendar — a RockServ job or your own private
                    work — takes its slot out automatically, so you can't be double-booked.
                  </Text>
                </View>
              )}
            </Card>
          </>
        )}

        <SectionLabel>Phone</SectionLabel>
        <TextInput
          style={styles.input}
          value={profile.phone}
          onChangeText={(v) => setProfile((p) => ({ ...p, phone: v }))}
          keyboardType="phone-pad"
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.primary}
        />

        <SectionLabel>Services & pricing</SectionLabel>
        {profile.services.map((s, i) => (
          <View key={`${s.name}-${i}`} style={styles.serviceBox}>
            <View style={styles.serviceRow}>
              <Text style={[styles.serviceText, { fontWeight: '700' }]}>
                {s.name}
              </Text>
              <Pressable onPress={() => removeService(i)}>
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            </View>
            <PriceBox service={s.name} value={s.priceFrom} onChange={(price) => priceService(i, price)} />
            <TextInput
              style={styles.serviceDescription}
              value={s.description ?? ''}
              onChangeText={(v) => describeService(i, v)}
              placeholder="What's included? Customers see this when they tap +"
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.primary}
              multiline
              maxLength={300}
            />
          </View>
        ))}
        <View style={styles.addServiceRow}>
          <TextInput
            style={[styles.input, { flex: 2, minWidth: 0, marginBottom: 0 }]}
            value={newServiceName}
            onChangeText={setNewServiceName}
            placeholder="Service..."
            returnKeyType="next"
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.primary}
          />
          <View style={styles.priceInputWrap}>
            <Text style={styles.priceInputPrefix}>as from £</Text>
            <TextInput
              style={styles.priceInput}
              value={newServicePrice}
              onChangeText={(v) => setNewServicePrice((before) => typePrice(before, v))}
              accessibilityLabel="Price in pounds, optional"
              keyboardType="decimal-pad"
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.primary}
              onSubmitEditing={addService}
            />
          </View>
          <Pressable style={styles.addButton} onPress={addService}>
            <Text style={styles.addButtonText}>Add</Text>
          </Pressable>
        </View>
        <Text style={styles.priceHint}>No set price? Leave it blank and customers see "{ON_REQUEST}".</Text>

        {listingId && (
          <>
            <SectionLabel>Gallery</SectionLabel>
            <Text style={styles.galleryHint}>Show off your past work — customers see these on your listing.</Text>
            <View style={styles.galleryGrid}>
              {gallery.map((image) => (
                <View key={image.id} style={styles.galleryItem}>
                  <Image source={{ uri: image.url }} style={styles.galleryImage} resizeMode="cover" />
                  <Pressable style={styles.galleryRemove} onPress={() => handleRemoveGalleryImage(image.id)} hitSlop={8}>
                    <Ionicons name="close" size={14} color="#fff" />
                  </Pressable>
                </View>
              ))}
              <Pressable style={styles.galleryAdd} onPress={handleAddGalleryImage} disabled={galleryUploading}>
                <Ionicons name={galleryUploading ? 'hourglass-outline' : 'add'} size={22} color={colors.primary} />
              </Pressable>
            </View>
          </>
        )}

        <View style={{ height: spacing.lg }} />
        <Button title={listingId ? 'Save changes' : 'Create listing'} onPress={handleSave} loading={saving} />
        {listingId && (
          <View style={{ marginTop: spacing.sm }}>
            <Button title="Delete listing" variant="danger" onPress={handleDelete} loading={deleting} />
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  statusBanner: { borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md },
  statusBannerText: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, letterSpacing: 0.1 },
  subtitle: { fontSize: 13, color: colors.textMuted, marginTop: 4, marginBottom: spacing.md },
  availabilityCard: { marginTop: spacing.xs, marginBottom: spacing.md },
  availabilityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  availabilityLabel: { fontSize: 14, color: colors.text, flex: 1, marginRight: spacing.sm },
  availabilityHint: { fontSize: 11.5, color: colors.textMuted, marginTop: spacing.sm, lineHeight: 16 },
  bookingBox: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  bookingLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: spacing.md,
  },
  upsellText: { fontSize: 12.5, color: colors.textMuted, lineHeight: 18 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    fontSize: 14,
    color: colors.text,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    ...shadow.card,
  },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.xs, marginBottom: spacing.sm },
  suggestBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    ...shadow.card,
  },
  suggestHeading: { fontSize: 14, fontWeight: '800', color: colors.text },
  suggestBody: { fontSize: 12.5, color: colors.textMuted, marginTop: 3, lineHeight: 17 },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  suggestInput: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
  },
  proposalList: { marginTop: spacing.md, gap: 6 },
  proposalRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  proposalName: { fontSize: 13, fontWeight: '600', color: colors.text },
  proposalStatus: { fontSize: 11.5, color: colors.textMuted, marginLeft: 'auto' },
  serviceBox: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.sm },
  serviceDescription: {
    minHeight: 100,
    marginTop: spacing.sm,
    padding: 12,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
    textAlignVertical: 'top',
  },
  serviceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  serviceText: { fontSize: 14, color: colors.text, flex: 1 },
  priceHint: { fontSize: 12.5, color: colors.textMuted, marginTop: spacing.sm, marginBottom: spacing.md },
  remove: { fontSize: 12, color: colors.danger, fontWeight: '700' },
  addServiceRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, alignItems: 'center' },
  priceInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    ...shadow.card,
  },
  priceInputPrefix: { fontSize: 12.5, color: colors.textMuted, fontWeight: '600' },
  priceInput: { width: 56, fontSize: 14, color: colors.text, padding: spacing.sm, paddingLeft: 4 },
  addButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    borderRadius: radius.md,
    ...shadow.card,
  },
  addButtonText: { color: colors.textInverse, fontWeight: '700' },
  coverPreview: {
    width: '100%',
    height: 140,
    borderRadius: radius.lg,
    marginTop: spacing.xs,
    backgroundColor: colors.surfaceAlt,
  },
  coverPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
    borderStyle: 'dashed',
  },
  coverPlaceholderText: { fontSize: 12.5, color: colors.textFaint, marginTop: 6, fontWeight: '600' },
  galleryHint: { fontSize: 12.5, color: colors.textMuted, marginTop: 2, marginBottom: spacing.sm },
  galleryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  galleryItem: { width: 84, height: 84 },
  galleryImage: { width: 84, height: 84, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  galleryRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryAdd: {
    width: 84,
    height: 84,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
});

