import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BusinessTile } from '../../components/BusinessCard';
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

  const featured = businessListings.slice(0, 6);

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: spacing.xl }} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <View style={styles.locationPill}>
          <Ionicons name="location-outline" size={13} color={colors.info} />
          <Text style={styles.locationText}>Gibraltar</Text>
        </View>
        <Text style={styles.title}>What do you need help with?</Text>
        <View style={styles.search}>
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
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {popular.map((c) => (
              <Pressable key={c.id} style={styles.chip} onPress={() => navigation.navigate('CompanyList', { categoryId: c.id })}>
                <Text style={styles.chipText}>{c.name}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.grid}>
            {CATEGORY_GROUPS.map((group) => {
              const groupCategories = categories.filter((c) => c.groupId === group.id);
              const comingSoon = groupCategories.length > 0 && groupCategories.every((c) => c.status === 'coming-soon');
              return (
                <Pressable
                  key={group.id}
                  style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}
                  onPress={() => navigation.navigate('CategoryGroup', { groupId: group.id })}
                >
                  <View style={styles.tileIcon}>
                    <Ionicons name={group.icon} size={22} color={comingSoon ? colors.textFaint : colors.info} />
                  </View>
                  <Text style={[styles.tileName, comingSoon && { color: colors.textMuted }]}>{group.name}</Text>
                  <Text style={styles.tileDescription} numberOfLines={1}>
                    {comingSoon ? 'Coming soon' : group.description}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {featured.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>On RockServ</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.md, paddingRight: spacing.lg }}>
                {featured.map((b) => (
                  <Pressable key={b.id} style={styles.featureCard} onPress={() => navigation.navigate('CompanyDetail', { companyId: b.id })}>
                    {b.coverPhotoUrl ? (
                      <Image source={{ uri: b.coverPhotoUrl }} style={styles.featureImage} resizeMode="cover" />
                    ) : (
                      <View style={[styles.featureImage, { backgroundColor: b.color, alignItems: 'center', justifyContent: 'center' }]}>
                        <Text style={styles.featureInitial}>{b.name.charAt(0)}</Text>
                      </View>
                    )}
                    <View style={{ padding: 10, gap: 5 }}>
                      <Text style={styles.featureName} numberOfLines={1}>{b.name}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        {b.reviewCount === 0 && <NewBadge />}
                        <Text style={styles.featureMeta} numberOfLines={1}>
                          {categories.find((c) => c.id === b.categoryIds[0])?.name ?? ''} · {b.priceRange}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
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
  tileName: { fontSize: 15, fontWeight: '700', color: colors.primary },
  tileDescription: { fontSize: 12, color: colors.textMuted },
  section: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.sm },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: colors.primary },
  featureCard: { width: 170, backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...shadow.card },
  featureImage: { width: '100%', height: 100 },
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
