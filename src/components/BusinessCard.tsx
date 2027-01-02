import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, shadow, spacing } from '../theme';
import { Company } from '../types';
import { useOpenState } from '../utils/openingHours';
import { describeReplySpeed } from '../utils/waiting';
import { FounderBadge, NewBadge, RatingBadge } from './ui';

// A business's initials on its own colour: stands in for a logo.
export function BusinessTile({ name, color, size }: { name: string; color: string; size: number }) {
  const initials = name
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w.charAt(0)))
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: size * 0.34 }}>{initials}</Text>
    </View>
  );
}

// The big photo card used wherever customers browse a list of businesses:
// their work photo up top, then name, trade and whether they are open.
export function BusinessCard({
  company,
  tradeName,
  onPress,
}: {
  company: Company;
  tradeName?: string;
  onPress: () => void;
}) {
  const state = useOpenState(company.openingHours);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}>
      <View style={styles.photoWrap}>
        {company.coverPhotoUrl ? (
          <Image source={{ uri: company.coverPhotoUrl }} style={styles.photo} resizeMode="cover" />
        ) : (
          <View style={[styles.photo, { backgroundColor: company.color, opacity: 0.85 }]} />
        )}
        <View style={styles.photoBadge}>
          {company.reviewCount === 0 ? (
            <NewBadge onPhoto />
          ) : (
            <View style={styles.ratingPill}>
              <RatingBadge rating={company.rating} reviewCount={company.reviewCount} />
            </View>
          )}
        </View>
        {company.founder && (
          <View style={styles.founderBadge}>
            <FounderBadge onPhoto />
          </View>
        )}
        <View style={styles.tileWrap}>
          <BusinessTile name={company.name} color={company.color} size={44} />
        </View>
      </View>
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={1}>
          {company.name}
        </Text>
        <View style={styles.metaRow}>
          <Text style={styles.meta} numberOfLines={1}>
            {tradeName}
          </Text>
          {state && (
            <View style={styles.availability}>
              <View style={[styles.dot, { backgroundColor: state.open ? colors.success : colors.textFaint }]} />
              <Text style={[styles.meta, state.open && { color: colors.success, fontWeight: '700' }]}>{state.label}</Text>
            </View>
          )}
        </View>
        {/* Only once there are enough replies behind it to be a habit, and not
            while closed, when it would promise an answer nobody is there to give. */}
        {company.medianReplyMinutes != null && state?.open !== false && (
          <Text style={[styles.meta, { color: colors.success }]}>{describeReplySpeed(company.medianReplyMinutes)}</Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...shadow.card },
  photoWrap: { height: 170 },
  photo: { width: '100%', height: '100%' },
  photoBadge: { position: 'absolute', top: 12, left: 12 },
  founderBadge: { position: 'absolute', top: 12, right: 12 },
  ratingPill: { backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  tileWrap: {
    position: 'absolute',
    left: 12,
    bottom: -20,
    borderRadius: 15,
    borderWidth: 3,
    borderColor: colors.surface,
  },
  body: { paddingTop: 28, paddingHorizontal: 14, paddingBottom: 14, gap: 5 },
  name: { fontSize: 17, fontWeight: '800', color: colors.primary },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
  meta: { fontSize: 12.5, color: colors.textMuted },
  availability: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
