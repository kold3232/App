import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, EmptyState, ListingStatusPill } from '../../components/ui';
import { Screen } from '../../components/Screen';
import { useApp } from '../../context/AppContext';
import { useGridColumns, useIsDesktop } from '../../lib/layout';
import { colors, radius, shadow, spacing } from '../../theme';
import { ON_REQUEST, pounds } from '../../utils/servicePrice';

export default function MyListingScreen() {
  const { myListings, refreshMyListings, categories } = useApp();
  const navigation = useNavigation<any>();
  const isDesktop = useIsDesktop();
  const gridColumns = useGridColumns();
  // Adapts to how many listings there are: one gets a big feature card,
  // several sit in a grid. Phones keep the simple list either way.
  const single = isDesktop && myListings.length === 1;
  const columns = !isDesktop || single ? 1 : gridColumns;
  const categoryNames = (ids: string[]) =>
    ids.length > 0 ? ids.map((id) => categories.find((c) => c.id === id)?.name ?? id).join(', ') : 'No categories selected';
  const createListing = () => navigation.navigate('ListingEditor', { listingId: undefined });
  const STEPS = [
    { icon: 'create-outline' as const, title: 'Fill in your listing', body: 'Services, prices, photos and the areas you cover.' },
    { icon: 'shield-checkmark-outline' as const, title: 'We check it', body: 'RockServ reviews every listing before it goes live.' },
    { icon: 'people-outline' as const, title: 'Customers find you', body: 'Requests and bookings land in your Requests page.' },
  ];

  useFocusEffect(
    useCallback(() => {
      refreshMyListings();
    }, [refreshMyListings])
  );

  return (
    <Screen style={styles.container}>
      <FlatList
        data={myListings}
        keyExtractor={(item) => item.id ?? item.name}
        contentContainerStyle={styles.list}
        key={`cols-${columns}`}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? { gap: spacing.md } : undefined}
        ListHeaderComponent={
          <View style={isDesktop ? styles.headerRow : undefined}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>My listings</Text>
              <Text style={styles.subtitle}>This is what customers see when they browse RockServ.</Text>
            </View>
            {/* On a computer the add button sits up here, next to the title. */}
            {isDesktop && myListings.length > 0 && (
              <View style={{ width: 260 }}>
                <Button title="Apply for another listing" variant="outline" onPress={createListing} />
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          isDesktop ? (
            // On a computer: a proper getting-started card with the button
            // right there, instead of a lonely icon and a bar at the bottom.
            <View style={styles.startCard}>
              <View style={styles.startIcon}>
                <Ionicons name="storefront-outline" size={30} color={colors.info} />
              </View>
              <Text style={styles.startTitle}>Get your business on RockServ</Text>
              <Text style={styles.startBody}>Create your listing so customers in Gibraltar can find and book you.</Text>
              <View style={styles.steps}>
                {STEPS.map((step, i) => (
                  <View key={step.title} style={styles.step}>
                    <View style={styles.stepNum}>
                      <Text style={styles.stepNumText}>{i + 1}</Text>
                    </View>
                    <Ionicons name={step.icon} size={22} color={colors.primary} />
                    <Text style={styles.stepTitle}>{step.title}</Text>
                    <Text style={styles.stepBody}>{step.body}</Text>
                  </View>
                ))}
              </View>
              <View style={{ width: 280 }}>
                <Button title="Create your listing" onPress={createListing} />
              </View>
            </View>
          ) : (
          <EmptyState
            icon="storefront-outline"
            title="No listings yet"
            subtitle="Create your first listing so customers can find and book you."
          />
          )
        }
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        renderItem={({ item }) => {
          const open = () => navigation.navigate('ListingEditor', { listingId: item.id });
          const prices = item.services.map((sv) => sv.priceFrom).filter((v): v is number => v != null);
          if (single) {
            return (
              <Pressable onPress={open}>
                {({ pressed }) => (
                  <View style={[styles.featureCard, pressed && styles.cardPressed]}>
                    {item.coverPhotoUrl ? (
                      <Image source={{ uri: item.coverPhotoUrl }} style={styles.featureImage} resizeMode="cover" />
                    ) : (
                      <View style={[styles.featureImage, styles.avatarFallback]}>
                        <Ionicons name="image-outline" size={34} color={colors.textFaint} />
                        <Text style={styles.noPhoto}>Add a cover photo</Text>
                      </View>
                    )}
                    <View style={styles.featureBody}>
                      {item.listingStatus && item.listingStatus !== 'approved' && <ListingStatusPill status={item.listingStatus} />}
                      <Text style={styles.featureName}>{item.name || 'Untitled listing'}</Text>
                      <Text style={styles.tagline}>{item.tagline || 'No tagline yet'}</Text>
                      <Text style={styles.categories}>{categoryNames(item.categoryIds)}</Text>
                      <View style={styles.featureStats}>
                        <View style={styles.stat}>
                          <Text style={styles.statValue}>{item.services.length}</Text>
                          <Text style={styles.statLabel}>{item.services.length === 1 ? 'service' : 'services'}</Text>
                        </View>
                        <View style={styles.stat}>
                          <Text style={styles.statValue}>{prices.length > 0 ? pounds(Math.min(...prices)) : item.services.length > 0 ? ON_REQUEST : '—'}</Text>
                          <Text style={styles.statLabel}>{prices.length > 0 ? 'prices from' : 'prices'}</Text>
                        </View>
                      </View>
                      <View style={{ width: 220, marginTop: spacing.sm }}>
                        <Button title="Edit listing" variant="outline" onPress={open} />
                      </View>
                    </View>
                  </View>
                )}
              </Pressable>
            );
          }
          if (columns > 1) {
            return (
              <Pressable onPress={open} style={{ flex: 1, maxWidth: `calc((100% - ${(columns - 1) * spacing.md}px) / ${columns})` as any }}>
                {({ pressed }) => (
                  <View style={[styles.gridCard, pressed && styles.cardPressed]}>
                    {item.coverPhotoUrl ? (
                      <Image source={{ uri: item.coverPhotoUrl }} style={styles.gridImage} resizeMode="cover" />
                    ) : (
                      <View style={[styles.gridImage, styles.avatarFallback]}>
                        <Ionicons name="image-outline" size={26} color={colors.textFaint} />
                      </View>
                    )}
                    <View style={{ padding: spacing.md, gap: 3 }}>
                      <Text style={styles.listingName} numberOfLines={1}>{item.name || 'Untitled listing'}</Text>
                      <Text style={styles.tagline} numberOfLines={1}>{item.tagline || 'No tagline yet'}</Text>
                      <Text style={styles.categories} numberOfLines={1}>{categoryNames(item.categoryIds)}</Text>
                      {item.listingStatus && item.listingStatus !== 'approved' && (
                        <View style={{ marginTop: 6 }}>
                          <ListingStatusPill status={item.listingStatus} />
                        </View>
                      )}
                    </View>
                  </View>
                )}
              </Pressable>
            );
          }
          return (
          <Pressable onPress={open}>
            {({ pressed }) => (
              <Card style={pressed && styles.cardPressed}>
                <View style={styles.row}>
                  {item.coverPhotoUrl ? (
                    <Image source={{ uri: item.coverPhotoUrl }} style={styles.avatar} resizeMode="cover" />
                  ) : (
                    <View style={[styles.avatar, styles.avatarFallback]}>
                      <Ionicons name="storefront-outline" size={20} color={colors.textFaint} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listingName}>{item.name || 'Untitled listing'}</Text>
                    <Text style={styles.tagline} numberOfLines={1}>
                      {item.tagline || 'No tagline yet'}
                    </Text>
                    <Text style={styles.categories} numberOfLines={1}>
                      {item.categoryIds.length > 0
                        ? item.categoryIds.map((id) => categories.find((c) => c.id === id)?.name ?? id).join(', ')
                        : 'No categories selected'}
                    </Text>
                    {item.listingStatus && item.listingStatus !== 'approved' && (
                      <View style={{ marginTop: 6 }}>
                        <ListingStatusPill status={item.listingStatus} />
                      </View>
                    )}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
                </View>
              </Card>
            )}
          </Pressable>
          );
        }}
      />
      {!isDesktop && (
      <View style={[styles.addWrap, isDesktop && styles.addWrapDesktop]}>
        {/* Every new listing is checked by RockServ before customers see it. */}
        <Button
          title={myListings.length > 0 ? 'Apply for another listing' : 'Create your listing'}
          onPress={createListing}
        />
      </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  list: { padding: spacing.lg, paddingBottom: spacing.xl * 2, flexGrow: 1 },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, letterSpacing: 0.1 },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 4, marginBottom: spacing.md },
  cardPressed: { opacity: 0.85 },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  avatar: { width: 50, height: 50, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  listingName: { fontSize: 16, fontWeight: '700', color: colors.text },
  tagline: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  categories: { fontSize: 12, color: colors.primary, fontWeight: '600', marginTop: 4 },
  addWrap: { padding: spacing.lg, paddingTop: 0 },
  addWrapDesktop: { width: 360 + spacing.lg * 2 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm },
  featureCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    overflow: 'hidden',
    ...shadow.card,
  },
  featureImage: { width: '42%', minHeight: 280, backgroundColor: colors.surfaceAlt },
  noPhoto: { fontSize: 13, color: colors.textMuted, marginTop: 6 },
  featureBody: { flex: 1, padding: spacing.xl, gap: 6, alignItems: 'flex-start' },
  featureName: { fontSize: 26, fontWeight: '800', color: colors.primary },
  featureStats: { flexDirection: 'row', gap: spacing.xl, marginTop: spacing.md },
  stat: { gap: 2 },
  statValue: { fontSize: 22, fontWeight: '800', color: colors.text },
  statLabel: { fontSize: 12, color: colors.textMuted },
  gridCard: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...shadow.card },
  gridImage: { width: '100%', height: 170, backgroundColor: colors.surfaceAlt },
  startCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingVertical: 48,
    paddingHorizontal: spacing.xl,
    gap: 10,
    marginTop: spacing.md,
    ...shadow.card,
  },
  startIcon: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: colors.infoBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  startTitle: { fontSize: 24, fontWeight: '800', color: colors.primary },
  startBody: { fontSize: 15, color: colors.textMuted },
  steps: { flexDirection: 'row', gap: spacing.md, marginVertical: spacing.lg, width: '100%', maxWidth: 900 },
  step: { flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: radius.lg, padding: spacing.lg, gap: 8 },
  stepNum: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { color: colors.textInverse, fontSize: 12, fontWeight: '800' },
  stepTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  stepBody: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
});
