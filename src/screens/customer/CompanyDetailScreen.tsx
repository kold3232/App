import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useState } from 'react';
import { Dimensions, FlatList, Image, Modal, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BusinessTile } from '../../components/BusinessCard';
import { Button, Card, RatingBadge, SectionLabel } from '../../components/ui';
import { StarRating } from '../../components/StarRating';
import { useApp } from '../../context/AppContext';
import { BrowseStackParamList } from '../../navigation/types';
import { GalleryImage } from '../../types';
import { colors, radius, shadow, spacing } from '../../theme';
import { describeReplySpeed } from '../../utils/waiting';

type Props = NativeStackScreenProps<BrowseStackParamList, 'CompanyDetail'>;

const SCREEN_WIDTH = Dimensions.get('window').width;

export default function CompanyDetailScreen({ route, navigation }: Props) {
  const { businessListings, fetchGalleryImages, reviews } = useApp();
  const company = businessListings.find((c) => c.id === route.params.companyId);
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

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

  const prices = company.services.map((s) => s.priceFrom).filter((p): p is number => p != null);
  const lowestPrice = prices.length > 0 ? Math.min(...prices) : null;

  return (
    <View style={styles.container}>
    <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
      {company.coverPhotoUrl ? (
        <Image source={{ uri: company.coverPhotoUrl }} style={styles.cover} resizeMode="cover" />
      ) : (
        <View style={[styles.cover, { backgroundColor: company.color }]} />
      )}

      <View style={styles.body}>
        <View style={styles.headCard}>
          <View style={styles.headRow}>
            <BusinessTile name={company.name} color={company.color} size={52} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{company.name}</Text>
              {company.tagline ? <Text style={styles.tagline}>{company.tagline}</Text> : null}
            </View>
          </View>
          <View style={styles.metaRow}>
            <RatingBadge rating={company.rating} reviewCount={company.reviewCount} />
            <Text style={styles.meta}>{company.priceRange}</Text>
            <View style={styles.availabilityRow}>
              <View style={[styles.availabilityDot, { backgroundColor: company.availableNow ? colors.success : colors.textFaint }]} />
              <Text style={styles.meta}>{company.availableNow ? 'Available now' : 'Unavailable right now'}</Text>
            </View>
            {company.yearsActive > 0 && <Text style={styles.meta}>{company.yearsActive} yrs in Gibraltar</Text>}
          </View>
          {company.medianReplyMinutes != null && (
            <View style={styles.replyRow}>
              <Ionicons name="flash-outline" size={14} color={colors.success} />
              <Text style={styles.replyText}>
                {describeReplySpeed(company.medianReplyMinutes)}
                {company.replySampleCount ? ` · across ${company.replySampleCount} jobs` : ''}
              </Text>
            </View>
          )}
        </View>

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
            company.services.map((s, i) => (
              <View key={`${s.name}-${i}`} style={[styles.serviceRow, i > 0 && styles.serviceDivider]}>
                <Text style={styles.listItem}>{s.name}</Text>
                <Text style={styles.servicePrice}>
                  {s.priceFrom != null ? (
                    <>
                      <Text style={styles.servicePriceFrom}>from </Text>£{s.priceFrom}
                    </>
                  ) : (
                    'On request'
                  )}
                </Text>
              </View>
            ))
          )}
        </Card>

        {/* Empty Gallery and Reviews boxes are hidden rather than shown as
            "No photos yet" / "No reviews yet": they made new listings look empty. */}
        {gallery.length > 0 && (
          <Card style={styles.section}>
            <SectionLabel>Their work</SectionLabel>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.galleryRow}>
              {gallery.map((image, index) => (
                <Pressable key={image.id} onPress={() => setViewerIndex(index)}>
                  <Image source={{ uri: image.url }} style={styles.galleryImage} resizeMode="cover" />
                </Pressable>
              ))}
            </ScrollView>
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

        {/* Unavailable businesses can still be asked for a quote; the note just
            sets expectations on reply time. */}
        {!company.availableNow && (
          <View style={styles.unavailableNote}>
            <Ionicons name="time-outline" size={15} color={colors.textMuted} />
            <Text style={styles.unavailableNoteText}>
              {company.name} isn't available right now. You can still request a quote, but replies may be slower.
            </Text>
          </View>
        )}
      </View>
    </ScrollView>

      {/* Booking a slot outright is opt-in per business — most price the job
          first. Where it is off, asking for a quote is the only route. */}
      <View style={styles.bottomBar}>
        {lowestPrice != null && (
          <View>
            <Text style={styles.fromLabel}>Prices from</Text>
            <Text style={styles.fromPrice}>£{lowestPrice}</Text>
          </View>
        )}
        <View style={{ flex: 1, gap: spacing.sm }}>
          {company.liveBookingEnabled && (
            <Button
              title="Book a time"
              variant="accent"
              onPress={() => navigation.navigate('InstantBook', { companyId: company.id })}
            />
          )}
          <Button
            title="Request a quote"
            variant={company.liveBookingEnabled ? 'outline' : 'accent'}
            onPress={() =>
              navigation.navigate('RequestQuote', {
                companyId: company.id,
                prefillFromRequestId: route.params.prefillFromRequestId,
              })
            }
          />
        </View>
      </View>

      <Modal visible={viewerIndex !== null} animationType="fade" onRequestClose={() => setViewerIndex(null)}>
        <SafeAreaView style={styles.viewerContainer}>
          <Pressable style={styles.viewerClose} onPress={() => setViewerIndex(null)} hitSlop={12}>
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
          {viewerIndex !== null && (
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
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  cover: { width: '100%', height: 200, backgroundColor: colors.surfaceAlt },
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
  viewerContainer: { flex: 1, backgroundColor: '#000' },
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
