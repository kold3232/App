import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { BusinessTile } from '../../components/BusinessCard';
import { RowScroller } from '../../components/RowScroller';
import { useGridColumns, useIsDesktop, useIsWide } from '../../lib/layout';
import { NewBadge } from '../../components/ui';
import { CATEGORY_GROUPS } from '../../data/categoryGroups';
import { useApp } from '../../context/AppContext';
import { BrowseStackParamList } from '../../navigation/types';
import { colors, radius, shadow, spacing } from '../../theme';

type Props = NativeStackScreenProps<BrowseStackParamList, 'CategoryList'>;

// Shortcuts to the trades people look for most, shown under the search bar.
const POPULAR_CATEGORY_IDS = ['plumbers', 'electricians', 'cleaning', 'aircon', 'builders'];

export default function CategoryListScreen({ navigation }: Props) {
  const { categories, businessListings } = useApp();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const popular = POPULAR_CATEGORY_IDS.map((id) => categories.find((c) => c.id === id)).filter(
    (c): c is NonNullable<typeof c> => !!c && c.status === 'live'
  );

  // Search matches a business's name, tagline, services and trades, so
  // "boiler" finds a plumber that lists boiler repairs.
  const results = useMemo(() => {
    if (!q) return [];
    return businessListings.filter((b) => {
      const tradeNames = b.categoryIds.map((id) => categories.find((c) => c.id === id)?.name ?? '');
      const haystack = [b.name, b.tagline, ...b.services.map((s) => s.name), ...tradeNames].join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }, [q, businessListings, categories]);
  const matchingTrades = q ? categories.filter((c) => c.status === 'live' && c.name.toLowerCase().includes(q)) : [];

  const isDesktop = useIsDesktop();
  const wide = useIsWide();
  const { width } = useWindowDimensions();
  // A computer shows the cards in a grid, so it has room for two more.
  // Two full rows on a computer: 4 across on a laptop, 5 on a wide screen.
  const perRow = useGridColumns() === 3 ? 5 : 4;
  const featured = businessListings.slice(0, isDesktop ? perRow * 2 : 6);
  // With only a few businesses live, let them fill the row instead of
  // leaving small cards and a gap on the right.
  const featuredPerRow = Math.max(3, Math.min(perRow, featured.length));

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: spacing.xl }} keyboardShouldPersistTaps="handled">
      <View style={[styles.header, isDesktop && styles.heroDesktop]}>
        <View style={[styles.locationPill, isDesktop && styles.heroPill]}>
          <Ionicons name="location-outline" size={13} color={isDesktop ? '#CFE0FF' : colors.info} />
          <Text style={[styles.locationText, isDesktop && { color: '#CFE0FF' }]}>Gibraltar</Text>
        </View>
        <Text style={[styles.title, isDesktop && styles.heroTitle]}>What do you need help with?</Text>
        {isDesktop && (
          <Text style={styles.heroSub}>Checked local businesses. Get a quote, chat and pay, all in one place.</Text>
        )}
        <View style={[styles.search, isDesktop && styles.heroSearch]}>
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Plumber, cleaner, electrician…"
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.primary}
            returnKeyType="search"
            accessibilityLabel="Search trades and businesses"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={colors.textFaint} />
            </Pressable>
          )}
        </View>
        {isDesktop && !q && (
          <View style={styles.heroChips}>
            <Text style={styles.heroChipsLabel}>Popular:</Text>
            {popular.map((c) => (
              <Pressable key={c.id} style={styles.heroChip} onPress={() => navigation.navigate('CompanyList', { categoryId: c.id })}>
                <Text style={styles.heroChipText}>{c.name}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {q ? (
        <View style={styles.section}>
          {matchingTrades.map((c) => (
            <Pressable key={c.id} style={styles.resultRow} onPress={() => navigation.navigate('CompanyList', { categoryId: c.id })}>
              <View style={styles.resultIcon}>
                <Ionicons name={c.icon} size={18} color={colors.info} />
              </View>
              <Text style={styles.resultName}>All {c.name}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
            </Pressable>
          ))}
          {results.map((b) => (
            <Pressable key={b.id} style={styles.resultRow} onPress={() => navigation.navigate('CompanyDetail', { companyId: b.id })}>
              <BusinessTile name={b.name} color={b.color} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={styles.resultName} numberOfLines={1}>{b.name}</Text>
                <Text style={styles.resultTagline} numberOfLines={1}>{b.tagline}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
            </Pressable>
          ))}
          {matchingTrades.length === 0 && results.length === 0 && (
            <Text style={styles.noResults}>Nothing matches “{query.trim()}” yet. Try a trade, like “plumber”.</Text>
          )}
        </View>
      ) : (
        <>
          {!isDesktop && (
          <RowScroller contentContainerStyle={styles.chips}>
            {popular.map((c) => (
              <Pressable key={c.id} style={styles.chip} onPress={() => navigation.navigate('CompanyList', { categoryId: c.id })}>
                <Text style={styles.chipText}>{c.name}</Text>
              </Pressable>
            ))}
          </RowScroller>
          )}

          {isDesktop && <Text style={[styles.sectionTitle, styles.desktopSectionTitle, wide && styles.sectionTitleWide]}>Browse by type</Text>}
          <View style={[styles.grid, isDesktop && styles.gridDesktop]}>
            {CATEGORY_GROUPS.map((group) => {
              const groupCategories = categories.filter((c) => c.groupId === group.id);
              const comingSoon = groupCategories.length > 0 && groupCategories.every((c) => c.status === 'coming-soon');
              return (
                <Pressable
                  key={group.id}
                  style={({ pressed }) => [styles.tile, isDesktop && styles.tileDesktop, wide && styles.tileWide, isDesktop && width < 1340 && styles.tileHalf, pressed && { opacity: 0.85 }]}
                  onPress={() => navigation.navigate('CategoryGroup', { groupId: group.id })}
                >
                  <View style={[styles.tileIcon, isDesktop && styles.tileIconDesktop, wide && styles.tileIconWide]}>
                    <Ionicons name={group.icon} size={wide ? 36 : isDesktop ? 26 : 22} color={comingSoon ? colors.textFaint : colors.info} />
                  </View>
                  <View style={isDesktop ? { flex: 1, gap: 2 } : { gap: 4 }}>
                    <Text style={[styles.tileName, isDesktop && { fontSize: 17 }, wide && { fontSize: 22 }, comingSoon && { color: colors.textMuted }]}>{group.name}</Text>
                    <Text style={[styles.tileDescription, isDesktop && { fontSize: 13 }, wide && { fontSize: 15 }]} numberOfLines={isDesktop ? 2 : 1}>
                      {comingSoon ? 'Coming soon' : group.description}
                    </Text>
                  </View>
                  {isDesktop && !comingSoon && <Ionicons name="chevron-forward" size={wide ? 24 : 18} color={colors.textFaint} />}
                </Pressable>
              );
            })}
          </View>

          {featured.length > 0 && (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, wide && styles.sectionTitleWide]}>On RockServ</Text>
              <RowScroller contentContainerStyle={{ gap: spacing.md, paddingRight: isDesktop ? 0 : spacing.lg }}>
                {featured.map((b) => (
                  <Pressable key={b.id} style={[styles.featureCard, isDesktop && { width: `calc((100% - ${(featuredPerRow - 1) * spacing.md}px) / ${featuredPerRow})` as any }]} onPress={() => navigation.navigate('CompanyDetail', { companyId: b.id })}>
                    {b.coverPhotoUrl ? (
                      <Image source={{ uri: b.coverPhotoUrl }} style={[styles.featureImage, wide && styles.featureImageWide]} resizeMode="cover" />
                    ) : (
                      <View style={[styles.featureImage, wide && styles.featureImageWide, { backgroundColor: b.color, alignItems: 'center', justifyContent: 'center' }]}>
                        <Text style={styles.featureInitial}>{b.name.charAt(0)}</Text>
                      </View>
                    )}
                    <View style={{ padding: 10, gap: 5 }}>
                      <Text style={[styles.featureName, wide && { fontSize: 17 }]} numberOfLines={1}>{b.name}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {b.reviewCount === 0 && <NewBadge />}
                        <Text style={[styles.featureMeta, wide && { fontSize: 14 }]} numberOfLines={1}>
                          {categories.find((c) => c.id === b.categoryIds[0])?.name ?? ''}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                ))}
              </RowScroller>
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  header: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: colors.infoBg,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  locationText: { color: colors.info, fontSize: 12, fontWeight: '700' },
  title: { fontSize: 25, fontWeight: '800', color: colors.primary, letterSpacing: -0.3 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 14,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, fontSize: 15, color: colors.text },
  chips: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm },
  chip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.primary },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md - 4,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  tile: {
    width: '48.3%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 4,
    ...shadow.card,
  },
  tileIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.infoBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  heroDesktop: {
    backgroundColor: colors.primary,
    margin: spacing.lg,
    marginBottom: 0,
    borderRadius: radius.xl,
    borderBottomWidth: 0,
    paddingHorizontal: 40,
    paddingTop: 36,
    paddingBottom: 32,
    gap: 14,
  },
  heroPill: { backgroundColor: 'rgba(255,255,255,0.12)' },
  heroTitle: { color: colors.textInverse, fontSize: 38 },
  heroSub: { color: 'rgba(255,255,255,0.72)', fontSize: 16, marginTop: -6 },
  heroSearch: { backgroundColor: colors.surface, height: 56, maxWidth: 720, borderWidth: 0 },
  heroChips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  heroChipsLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 13, fontWeight: '700', marginRight: 2 },
  heroChip: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  heroChipText: { color: colors.textInverse, fontSize: 13, fontWeight: '600' },
  desktopSectionTitle: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg + 4 },
  gridDesktop: { gap: spacing.md, justifyContent: 'flex-start', paddingTop: spacing.sm },
  tileDesktop: {
    width: `calc((100% - ${3 * spacing.md}px) / 4)` as any,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 22,
  },
  tileWide: { gap: 16, paddingHorizontal: 22, paddingVertical: 26 },
  // A small window: two by two, so the names are never squeezed.
  tileHalf: { width: `calc((100% - ${spacing.md}px) / 2)` as any },
  tileIconDesktop: { width: 48, height: 48, borderRadius: 14, marginBottom: 0 },
  tileIconWide: { width: 72, height: 72, borderRadius: 20 },
  tileName: { fontSize: 15, fontWeight: '700', color: colors.primary },
  tileDescription: { fontSize: 12, color: colors.textMuted },
  section: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.sm },
  sectionTitleWide: { fontSize: 22 },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: colors.primary },
  featureCard: { width: 170, backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...shadow.card },
  featureImage: { width: '100%', height: 100 },
  // Four to a row on a computer instead of a sideways strip.
  featureImageWide: { height: 104 },
  featureInitial: { color: '#FFFFFF', fontSize: 30, fontWeight: '800' },
  featureName: { fontSize: 14, fontWeight: '700', color: colors.primary },
  featureMeta: { fontSize: 12, color: colors.textMuted, flexShrink: 1 },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 12,
  },
  resultIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.infoBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultName: { fontSize: 15, fontWeight: '700', color: colors.primary },
  resultTagline: { fontSize: 12.5, color: colors.textMuted, marginTop: 2 },
  noResults: { fontSize: 14, color: colors.textMuted, textAlign: 'center', marginTop: spacing.lg },
});
