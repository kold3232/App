import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useState } from 'react';
import { Dimensions, FlatList, Image, Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { RowScroller } from '../../components/RowScroller';
import { useIsDesktop } from '../../lib/layout';
import { BusinessTile } from '../../components/BusinessCard';
import { Button, Card, FounderBadge, RatingBadge, SectionLabel } from '../../components/ui';
import { ServiceChat } from '../../components/ServiceChat';
import { StarRating } from '../../components/StarRating';
import { useApp } from '../../context/AppContext';
import { ON_REQUEST, pounds } from '../../utils/servicePrice';
import { BrowseStackParamList } from '../../navigation/types';
import { GalleryImage, ServiceLine } from '../../types';
import { colors, radius, shadow, spacing } from '../../theme';
import { DAY_NAMES, describeDay, gibraltarNow, useOpenState } from '../../utils/openingHours';
import { describeReplySpeed } from '../../utils/waiting';

type Props = NativeStackScreenProps<BrowseStackParamList, 'CompanyDetail'>;

const SCREEN_WIDTH = Dimensions.get('window').width;

export default function CompanyDetailScreen({ route, navigation }: Props) {
  const { businessListings, fetchGalleryImages, reviews, instantBookingOn } = useApp();
  const company = businessListings.find((c) => c.id === route.params.companyId);
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [chatService, setChatService] = useState<ServiceLine | null>(null);
  const [openService, setOpenService] = useState<number | null>(null);
  const state = useOpenState(company?.openingHours);
  const isDesktop = useIsDesktop();
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    if (!company) return;
    fetchGalleryImages(company.id).then(setGallery);
  }, [company, fetchGalleryImages]);

  const companyReviews = useMemo(
    () =>
      company
        ? reviews
            .filter((r) => r.companyId === company.id)
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        : [],
    [reviews, company]
  );

  if (!company) return null;

  const canBookTime = instantBookingOn && company.liveBookingEnabled;

  const prices = company.services.map((s) => s.priceFrom).filter((p): p is number => p != null);
  const lowestPrice = prices.length > 0 ? Math.min(...prices) : null;

  const cover = (
    <View style={[styles.coverWrap, isDesktop && styles.coverWrapDesktop, isDesktop && !company.coverPhotoUrl && styles.coverWrapDesktopPlain]}>
      {company.coverPhotoUrl ? (
        isDesktop ? (
          // A computer shows the whole photo, never cropped: the same picture,
          // blurred, fills the space either side of it.
          <>
            <Image source={{ uri: company.coverPhotoUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={24} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(11,23,48,0.35)' }]} />
            <Image source={{ uri: company.coverPhotoUrl }} style={StyleSheet.absoluteFill} resizeMode="contain" />
          </>
        ) : (
          <Image source={{ uri: company.coverPhotoUrl }} style={styles.cover} resizeMode="cover" />
        )
      ) : (
        <View style={[isDesktop ? StyleSheet.absoluteFill : styles.cover, { backgroundColor: company.color }]} />
      )}
    </View>
  );

  const headCard = (
    <View style={[styles.headCard, isDesktop && styles.headCardDesktop]}>
      <View style={styles.headRow}>
        <BusinessTile name={company.name} color={company.color} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{company.name}</Text>
          {company.tagline ? <Text style={styles.tagline}>{company.tagline}</Text> : null}
        </View>
      </View>
      <View style={styles.metaRow}>
        <RatingBadge rating={company.rating} reviewCount={company.reviewCount} />
        {company.founder && <FounderBadge />}
        {state && (
          <View style={styles.availabilityRow}>
            <View style={[styles.availabilityDot, { backgroundColor: state.open ? colors.success : colors.textFaint }]} />
            <Text style={[styles.meta, state.open && { color: colors.success }]}>{state.label}</Text>
          </View>
        )}
        {company.yearsActive > 0 && <Text style={styles.meta}>{company.yearsActive} yrs in Gibraltar</Text>}
      </View>
      {company.medianReplyMinutes != null && state?.open !== false && (
        <View style={styles.replyRow}>
          <Ionicons name="flash-outline" size={14} color={colors.success} />
          <Text style={styles.replyText}>
            {describeReplySpeed(company.medianReplyMinutes)}
            {company.replySampleCount ? ` · across ${company.replySampleCount} jobs` : ''}
          </Text>
        </View>
      )}
    </View>
  );

  const actions = (
    <>
      {lowestPrice != null && (
        <View>
          <Text style={styles.fromLabel}>Prices from</Text>
          <Text style={styles.fromPrice}>{pounds(lowestPrice)}</Text>
        </View>
      )}
      <View style={isDesktop ? { gap: spacing.sm } : { flex: 1, gap: spacing.sm }}>
        {canBookTime && (
          <Button
            title="Book a time"
            variant="accent"
            onPress={() => navigation.navigate('InstantBook', { companyId: company.id })}
          />
        )}
        <Button
          title="Request a quote"
          variant={canBookTime ? 'outline' : 'accent'}
          onPress={() =>
            navigation.navigate('RequestQuote', {
              companyId: company.id,
              prefillFromRequestId: route.params.prefillFromRequestId,
            })
          }
        />
      </View>
    </>
  );

  const details = (
    <>
      {company.description ? (
        <Card style={styles.section}>
          <SectionLabel>About</SectionLabel>
          <Text style={styles.description}>{company.description}</Text>
        </Card>
      ) : null}

      <Card style={styles.section}>
        <SectionLabel>Services & prices</SectionLabel>
        {company.services.length === 0 ? (
          <Text style={styles.description}>Ask for a quote and they'll price the job for you.</Text>
        ) : (
          // One open at a time. A computer shows tiles, a phone shows rows.
          <View style={isDesktop ? styles.serviceGrid : undefined}>
            {company.services.map((s, i) => {
              const open = openService === i || company.services.length === 1;
              const price =
                s.priceFrom != null ? (
                  <>
                    <Text style={styles.servicePriceFrom}>from </Text>{pounds(s.priceFrom)}
                  </>
                ) : isDesktop ? (
                  'Price on request'
                ) : (
                  ON_REQUEST
                );
              // On a computer the description opens full width under the row
              // its tile is in, so no gaps are left between tiles.
              const perRow = Math.min(3, Math.max(2, company.services.length));
              const rowEnd = Math.min(company.services.length - 1, Math.floor(i / perRow) * perRow + perRow - 1);
              const rowStart = Math.floor(i / perRow) * perRow;
              const only = company.services.length === 1;
              const shown = isDesktop
                ? i === rowEnd
                  ? only ? 0 : openService !== null && openService >= rowStart && openService <= rowEnd ? openService : null
                  : null
                : open ? i : null;
              const body = shown !== null && (
                <View style={isDesktop ? styles.servicePanel : [styles.serviceBody, { paddingBottom: spacing.md }]}>
                  <View style={isDesktop && { flex: 1, gap: 4 }}>
                    {isDesktop && <Text style={styles.serviceTileName}>{company.services[shown].name}</Text>}
                    <Text style={styles.serviceDescription}>
                      {company.services[shown].description?.trim() || "Tell them what you need and they'll price it for you."}
                    </Text>
                  </View>
                  <Button
                    title="Request a quote for this"
                    variant="accent"
                    onPress={() => setChatService(company.services[shown])}
                  />
                </View>
              );
              const sign =
                company.services.length > 1 ? (
                  <View style={[styles.serviceSign, open && styles.serviceSignOpen]}>
                    <Ionicons name={open ? 'remove' : 'add'} size={18} color={open ? colors.textInverse : colors.info} />
                  </View>
                ) : null;
              return (
                <React.Fragment key={`${s.name}-${i}`}>
                <View
                  style={
                    isDesktop
                      ? [styles.serviceTile, open && styles.serviceTileOpen, { width: only ? '100%' : fitWidth(company.services.length, 3, spacing.sm + 4) }]
                      : i > 0 && styles.serviceDivider
                  }
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={s.name}
                    accessibilityState={{ expanded: open }}
                    disabled={company.services.length === 1}
                    onPress={() => setOpenService(open ? null : i)}
                    style={isDesktop ? styles.serviceTileHead : styles.serviceRow}
                  >
                    {isDesktop ? (
                      <>
                        <View style={{ flex: 1, gap: 6 }}>
                          <Text style={styles.serviceTileName} numberOfLines={2}>{s.name}</Text>
                          <Text style={styles.serviceTilePrice}>{price}</Text>
                        </View>
                        {sign}
                      </>
                    ) : (
                      <>
                        <Text style={[styles.listItem, open && { fontWeight: '700' }]}>{s.name}</Text>
                        <Text style={styles.servicePrice}>{price}</Text>
                        {sign}
                      </>
                    )}
                  </Pressable>
                  {!isDesktop && body}
                </View>
                {isDesktop && body}
                </React.Fragment>
              );
            })}
          </View>
        )}
      </Card>

      {company.openingHours && (
        <Card style={styles.section}>
          <SectionLabel>Opening hours</SectionLabel>
          <View style={styles.hours}>
            {company.openingHours.map((day, i) => {
              const today = i === gibraltarNow().day;
              return (
                <View key={DAY_NAMES[i]} style={styles.hoursRow}>
                  <Text style={[styles.hoursText, today && styles.hoursToday]}>
                    {DAY_NAMES[i]}
                    {today ? ' (today)' : ''}
                  </Text>
                  <Text style={[styles.hoursText, !day && { color: colors.textMuted }, today && styles.hoursToday]}>{describeDay(day)}</Text>
                </View>
              );
            })}
          </View>
        </Card>
      )}

      {/* Empty Gallery and Reviews boxes are hidden rather than shown as
          "No photos yet" / "No reviews yet": they made new listings look empty. */}
      {gallery.length > 0 && (
        <Card style={styles.section}>
          <SectionLabel>Their work</SectionLabel>
          <RowScroller contentContainerStyle={styles.galleryRow}>
            {gallery.map((image, index) => (
              <Pressable key={image.id} onPress={() => setViewerIndex(index)} style={isDesktop ? { width: fitWidth(gallery.length, 4, spacing.sm) } : undefined}>
                <Image source={{ uri: image.url }} style={[styles.galleryImage, isDesktop && styles.galleryImageDesktop]} resizeMode="cover" />
              </Pressable>
            ))}
          </RowScroller>
        </Card>
      )}

      {companyReviews.length > 0 && (
        <Card style={styles.section}>
          <SectionLabel>Reviews</SectionLabel>
          {companyReviews.map((review) => (
            <View key={review.id} style={styles.reviewRow}>
              <View style={styles.reviewHeader}>
                <StarRating rating={review.rating} size={14} />
                <Text style={styles.reviewDate}>{new Date(review.createdAt).toLocaleDateString()}</Text>
              </View>
              {review.comment ? <Text style={styles.reviewComment}>{review.comment}</Text> : null}
            </View>
          ))}
        </Card>
      )}

      {/* Closed businesses can still be asked for a quote; the note just sets
          expectations on reply time. */}
      {state?.open === false && (
        <View style={styles.unavailableNote}>
          <Ionicons name="time-outline" size={15} color={colors.textMuted} />
          <Text style={styles.unavailableNoteText}>
            {state.next
              ? `${company.name} is closed now and opens ${state.next}. You can still request a quote, but don't expect a reply before then.`
              : `${company.name} is closed for now. You can still request a quote, but a reply may take a while.`}
          </Text>
        </View>
      )}
    </>
  );

  const current = viewerIndex !== null ? gallery[viewerIndex] : null;
  const viewer = (
    <Modal visible={viewerIndex !== null} animationType="fade" transparent={Platform.OS === 'web'} onRequestClose={() => setViewerIndex(null)}>
      <SafeAreaView style={styles.viewerContainer}>
        <Pressable style={styles.viewerClose} onPress={() => setViewerIndex(null)} hitSlop={12}>
          <Ionicons name="close" size={26} color="#fff" />
        </Pressable>
        {Platform.OS === 'web' ? (
          // The website shows one photo at a time with arrows. The swipe
          // pager below needs a fixed page size the browser never gave it,
          // which is why photos opened to a blank screen.
          current ? (
            <View style={styles.webViewer}>
              <Image source={{ uri: current.url }} style={{ width: width - 160, height: height - 120 }} resizeMode="contain" />
              {gallery.length > 1 && (
                <>
                  <Pressable
                    style={[styles.viewerArrow, { left: 24 }]}
                    onPress={() => setViewerIndex((i) => (i === null ? i : (i - 1 + gallery.length) % gallery.length))}
                  >
                    <Ionicons name="chevron-back" size={28} color="#fff" />
                  </Pressable>
                  <Pressable
                    style={[styles.viewerArrow, { right: 24 }]}
                    onPress={() => setViewerIndex((i) => (i === null ? i : (i + 1) % gallery.length))}
                  >
                    <Ionicons name="chevron-forward" size={28} color="#fff" />
                  </Pressable>
                  <Text style={styles.viewerCount}>
                    {(viewerIndex ?? 0) + 1} / {gallery.length}
                  </Text>
                </>
              )}
            </View>
          ) : null
        ) : (
          viewerIndex !== null && (
            <FlatList
              data={gallery}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              keyExtractor={(item) => item.id}
              initialScrollIndex={viewerIndex}
              getItemLayout={(_, index) => ({ length: SCREEN_WIDTH, offset: SCREEN_WIDTH * index, index })}
              renderItem={({ item }) => (
                <View style={styles.viewerPage}>
                  <Image source={{ uri: item.url }} style={styles.viewerImage} resizeMode="contain" />
                </View>
              )}
            />
          )
        )}
      </SafeAreaView>
    </Modal>
  );

  const serviceChat = chatService && (
    <ServiceChat
      company={company}
      service={chatService}
      onClose={() => setChatService(null)}
      onSent={(openRequestId) => {
        setChatService(null);
        // An iPhone will not open one window while another is still closing, so
        // wait for this one to go before Messages opens the real chat.
        setTimeout(
          () => (navigation as any).getParent()?.navigate('Messages', { openRequestId }),
          Platform.OS === 'ios' ? 600 : 0
        );
      }}
    />
  );

  if (isDesktop) {
    // Computer layout: photo across the top, details on the left, and the
    // business card with its buttons kept in view on the right.
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xl * 2 }}>
          {cover}
          <View style={styles.desktopRow}>
            <View style={styles.desktopMain}>{details}</View>
            <View style={styles.desktopSide}>
              {headCard}
              <View style={styles.sideActions}>{actions}</View>
            </View>
          </View>
        </ScrollView>
        {viewer}
      {serviceChat}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        {cover}
        <View style={styles.body}>
          {headCard}
          {details}
        </View>
      </ScrollView>

      {/* Booking a slot outright is opt-in per business — most price the job
          first. Where it is off, asking for a quote is the only route. */}
      <View style={styles.bottomBar}>{actions}</View>

      {viewer}
      {serviceChat}
    </View>
  );
}

/**
 * Width for one item in a row that adapts to how many items there are: a
 * single photo or service gets half the row rather than a lonely sliver,
 * two share it, and from there up to `max` sit side by side.
 */
function fitWidth(count: number, max: number, gap: number): any {
  const perRow = Math.min(max, Math.max(2, count));
  return `calc((100% - ${(perRow - 1) * gap}px) / ${perRow})`;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  cover: { width: '100%', height: 200, backgroundColor: colors.surfaceAlt },
  coverWrap: {},
  coverWrapDesktop: {
    height: 340,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginTop: spacing.lg,
    backgroundColor: colors.background,
  },
  // No cover photo: a slim colour band instead of a big empty block.
  coverWrapDesktopPlain: { height: 120 },
  desktopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg, marginTop: spacing.lg },
  desktopMain: { flex: 1, gap: spacing.md },
  desktopSide: { width: 340, gap: spacing.md, position: 'sticky' as any, top: spacing.lg },
  headCardDesktop: { ...shadow.card },
  sideActions: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, gap: spacing.md, ...shadow.card },
  // Four photos across, filling the card, 4:3 like a camera photo.
  galleryImageDesktop: { width: '100%', height: undefined, aspectRatio: 4 / 3 },
  serviceGrid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing.sm + 4, marginTop: spacing.sm },
  serviceTile: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 6,
    borderWidth: 1.5,
    borderColor: colors.surfaceAlt,
  },
  serviceTileOpen: { backgroundColor: colors.surface, borderColor: colors.accent },
  serviceTileHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  serviceSign: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.infoBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  serviceSignOpen: { backgroundColor: colors.info },
  servicePanel: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.infoBg,
  },
  serviceBody: { gap: spacing.md, marginTop: 4 },
  serviceDescription: { fontSize: 14, lineHeight: 21, color: colors.slate700 },
  serviceTileName: { fontSize: 14.5, fontWeight: '700', color: colors.text },
  serviceTilePrice: { fontSize: 18, fontWeight: '800', color: colors.primary },
  webViewer: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  viewerArrow: {
    position: 'absolute',
    top: '50%',
    width: 48,
    height: 48,
    marginTop: -24,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerCount: { position: 'absolute', bottom: spacing.lg, color: '#fff', fontSize: 14, fontWeight: '600' },
  body: { paddingHorizontal: spacing.md, marginTop: -36, gap: spacing.md },
  headCard: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, gap: 10, ...shadow.raised },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 20, fontWeight: '800', color: colors.primary },
  tagline: { fontSize: 13.5, color: colors.textMuted, marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  meta: { fontSize: 12.5, color: colors.textMuted, fontWeight: '600' },
  availabilityRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  availabilityDot: { width: 7, height: 7, borderRadius: 4 },
  replyRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  replyText: { fontSize: 12.5, color: colors.success, fontWeight: '700' },
  section: {},
  description: { fontSize: 14, color: colors.text, marginTop: spacing.sm, lineHeight: 21 },
  serviceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 11 },
  serviceDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  listItem: { fontSize: 14.5, color: colors.text, flex: 1, marginRight: spacing.sm },
  servicePrice: { fontSize: 14.5, fontWeight: '700', color: colors.primary },
  servicePriceFrom: { fontSize: 12, fontWeight: '400', color: colors.textMuted },
  hours: { marginTop: spacing.sm, maxWidth: 420 },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 4 },
  hoursText: { fontSize: 14, color: colors.text },
  hoursToday: { fontWeight: '800' },
  galleryRow: { gap: spacing.sm, marginTop: spacing.sm },
  galleryImage: { width: 130, height: 130, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  reviewRow: { paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.sm },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reviewDate: { fontSize: 11.5, color: colors.textMuted },
  reviewComment: { fontSize: 13.5, color: colors.text, marginTop: 6, lineHeight: 19 },
  unavailableNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  unavailableNoteText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    paddingBottom: 28,
  },
  fromLabel: { fontSize: 11, color: colors.textMuted },
  fromPrice: { fontSize: 18, fontWeight: '800', color: colors.primary },
  viewerContainer: { flex: 1, backgroundColor: Platform.OS === 'web' ? 'rgba(0,0,0,0.92)' : '#000' },
  viewerClose: {
    position: 'absolute',
    top: spacing.lg,
    right: spacing.lg,
    zIndex: 1,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerPage: { width: SCREEN_WIDTH, alignItems: 'center', justifyContent: 'center' },
  viewerImage: { width: SCREEN_WIDTH, height: '100%' },
});
