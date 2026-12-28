import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Button, Chip } from '../../components/ui';
import { Screen } from '../../components/Screen';
import { CATEGORY_GROUPS } from '../../data/categoryGroups';
import { useApp } from '../../context/AppContext';
import { useIsDesktop } from '../../lib/layout';
import { Category, CategoryGroupId } from '../../types';
import { colors, radius, shadow, spacing } from '../../theme';
import { notify } from '../../utils/alert';

const ICON_OPTIONS: Category['icon'][] = [
  'construct-outline', 'flash-outline', 'water-outline', 'color-palette-outline', 'hammer-outline',
  'snow-outline', 'leaf-outline', 'grid-outline', 'cube-outline', 'car-outline', 'color-wand-outline',
  'camera-outline', 'restaurant-outline', 'briefcase-outline', 'sparkles-outline', 'key-outline', 'bug-outline',
];

type Draft = {
  id: string | null;
  name: string;
  description: string;
  icon: Category['icon'];
  groupId: CategoryGroupId;
  live: boolean;
  needsCertificate: boolean;
  proposalId?: string;
};

export default function AdminCategoriesScreen() {
  const isDesktop = useIsDesktop();
  const { categories, pendingCategories, businessListings, rejectProposedCategory, saveCategory, moveListingInCategory } =
    useApp();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showOrder, setShowOrder] = useState(false);
  const [saving, setSaving] = useState(false);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    businessListings.forEach((b) => b.categoryIds.forEach((id) => m.set(id, (m.get(id) ?? 0) + 1)));
    return m;
  }, [businessListings]);

  function open(c: Category) {
    setShowOrder(false);
    setDraft({ id: c.id, name: c.name, description: c.description, icon: c.icon, groupId: c.groupId, live: c.status === 'live', needsCertificate: !!c.needsCertificate });
  }
  function openNew(name = '', proposalId?: string) {
    setShowOrder(false);
    // An approved suggestion goes live straight away; a new one starts as coming soon.
    setDraft({ id: null, name, description: '', icon: ICON_OPTIONS[0], groupId: 'other', live: !!proposalId, needsCertificate: false, proposalId });
  }
  async function save() {
    if (!draft) return;
    setSaving(true);
    const result = await saveCategory(draft);
    setSaving(false);
    if (result.error) {
      notify('Not saved', result.error);
      return;
    }
    setDraft(null);
  }

  const ordering = draft?.id
    ? businessListings
        .filter((b) => b.categoryIds.includes(draft.id!) && !b.id.startsWith('demo-'))
    : [];

  const list = (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Categories</Text>
          <Text style={styles.subtitle}>Tap a category to edit it. Live ones are bookable by customers.</Text>
        </View>
        <View style={{ width: 180 }}>
          <Button title="+ New category" variant="accent" onPress={() => openNew()} />
        </View>
      </View>

      {pendingCategories.length > 0 && (
        <View style={styles.suggestBox}>
          <View style={styles.suggestHead}>
            <Ionicons name="bulb-outline" size={18} color={colors.pending} />
            <Text style={styles.suggestTitle}>
              {pendingCategories.length} suggested by businesses
            </Text>
          </View>
          {pendingCategories.map((p) => (
            <View key={p.id} style={styles.suggestRow}>
              <Text style={styles.suggestName}>{p.name}</Text>
              <Pressable style={styles.linkBtn} onPress={() => openNew(p.name, p.id)}>
                <Text style={styles.linkBtnText}>Review & add</Text>
              </Pressable>
              <Pressable style={styles.ghostBtn} onPress={() => rejectProposedCategory(p.id)}>
                <Text style={styles.ghostBtnText}>Dismiss</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {CATEGORY_GROUPS.map((g) => {
        const inGroup = categories.filter((c) => c.groupId === g.id);
        if (inGroup.length === 0) return null;
        return (
          <View key={g.id} style={{ marginTop: spacing.lg }}>
            <Text style={styles.groupLabel}>
              {g.name} · {inGroup.length}
            </Text>
            <View style={styles.listCard}>
              {inGroup.map((c, i) => {
                const selected = draft?.id === c.id;
                const n = counts.get(c.id) ?? 0;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => open(c)}
                    style={[styles.row, i > 0 && styles.rowBorder, selected && styles.rowSelected]}
                  >
                    <View style={[styles.rowIcon, c.status !== 'live' && { backgroundColor: colors.surfaceAlt }]}>
                      <Ionicons name={c.icon} size={17} color={c.status === 'live' ? colors.accent : colors.textMuted} />
                    </View>
                    <Text style={styles.rowName} numberOfLines={1}>{c.name}</Text>
                    <Text style={styles.rowCount}>{isDesktop ? `${n} ${n === 1 ? 'business' : 'businesses'}` : n}</Text>
                    <View style={[styles.pill, c.status === 'live' ? styles.pillLive : styles.pillSoon]}>
                      <Text style={[styles.pillText, { color: c.status === 'live' ? colors.success : '#B45309' }]}>
                        {c.status === 'live' ? 'Live' : 'Coming soon'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );

  const editor = draft && (
    <ScrollView contentContainerStyle={{ padding: spacing.lg }}>
      <View style={styles.editorHead}>
        <Text style={styles.editorTitle}>{draft.id ? 'Edit category' : draft.proposalId ? 'Add suggested category' : 'New category'}</Text>
        <Pressable onPress={() => setDraft(null)} hitSlop={10}>
          <Ionicons name="close" size={22} color={colors.textMuted} />
        </Pressable>
      </View>
      <Text style={styles.fieldLabel}>Name</Text>
      <TextInput style={styles.input} value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} placeholder="e.g. Locksmiths" />
      <Text style={styles.fieldLabel}>Short description</Text>
      <TextInput style={styles.input} value={draft.description} onChangeText={(description) => setDraft({ ...draft, description })} placeholder="Shown under the name" />
      <Text style={styles.fieldLabel}>Group</Text>
      <View style={styles.wrap}>
        {CATEGORY_GROUPS.map((g) => (
          <Chip key={g.id} label={g.name} selected={draft.groupId === g.id} onPress={() => setDraft({ ...draft, groupId: g.id })} />
        ))}
      </View>
      <Text style={styles.fieldLabel}>Icon</Text>
      <View style={styles.wrap}>
        {ICON_OPTIONS.map((opt) => (
          <Pressable key={opt} style={[styles.iconOption, draft.icon === opt && styles.iconSelected]} onPress={() => setDraft({ ...draft, icon: opt })}>
            <Ionicons name={opt} size={18} color={draft.icon === opt ? colors.textInverse : colors.primary} />
          </Pressable>
        ))}
      </View>
      <View style={styles.liveRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.liveTitle}>Live for customers</Text>
          <Text style={styles.liveHint}>{draft.live ? 'Customers can book this now.' : 'Shown as coming soon.'}</Text>
        </View>
        <Switch value={draft.live} onValueChange={(live) => setDraft({ ...draft, live })} trackColor={{ false: colors.border, true: colors.accent }} />
      </View>
      <View style={[styles.liveRow, { marginTop: spacing.sm }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.liveTitle}>Needs a trade certificate</Text>
          <Text style={styles.liveHint}>
            {draft.needsCertificate
              ? 'Businesses must upload one before approval (you can still waive it).'
              : 'ID and insurance only.'}
          </Text>
        </View>
        <Switch
          value={draft.needsCertificate}
          onValueChange={(needsCertificate) => setDraft({ ...draft, needsCertificate })}
          trackColor={{ false: colors.border, true: colors.accent }}
        />
      </View>
      {draft.id && (
        <Pressable style={styles.orderLink} onPress={() => setShowOrder(!showOrder)}>
          <Ionicons name="swap-vertical" size={16} color={colors.accent} />
          <Text style={styles.orderLinkText}>
            {showOrder ? 'Hide business order' : `Change the order businesses appear in (${ordering.length})`}
          </Text>
        </Pressable>
      )}
      {draft.id && showOrder && (
        <View style={styles.orderList}>
          {ordering.length === 0 && <Text style={styles.liveHint}>No real businesses in this category yet.</Text>}
          {ordering.map((b, index) => (
            <View key={b.id} style={styles.orderRow}>
              <Text style={styles.orderIndex}>{index + 1}</Text>
              <Text style={styles.orderName} numberOfLines={1}>{b.name}</Text>
              <Pressable disabled={index === 0} hitSlop={8} onPress={() => moveListingInCategory(b.id, draft.id!, 'up')}>
                <Ionicons name="chevron-up" size={20} color={index === 0 ? colors.textFaint : colors.text} />
              </Pressable>
              <Pressable
                disabled={index === ordering.length - 1}
                hitSlop={8}
                onPress={() => moveListingInCategory(b.id, draft.id!, 'down')}
              >
                <Ionicons name="chevron-down" size={20} color={index === ordering.length - 1 ? colors.textFaint : colors.text} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      <View style={{ height: spacing.md }} />
      <Button
        title={draft.id ? 'Save changes' : 'Add category'}
        variant="accent"
        loading={saving}
        disabled={!draft.name.trim()}
        onPress={save}
      />
    </ScrollView>
  );

  return (
    <Screen style={styles.container}>
      {isDesktop ? (
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <View style={{ flex: 1 }}>{list}</View>
          {editor && <View style={styles.sidePanel}>{editor}</View>}
        </View>
      ) : (
        <>
          {list}
          <Modal visible={!!draft} animationType="slide" transparent onRequestClose={() => setDraft(null)}>
            <View style={styles.sheetBackdrop}>
              <View style={styles.sheet}>{editor}</View>
            </View>
          </Modal>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  suggestBox: { marginTop: spacing.lg, backgroundColor: '#FFF8EB', borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: '#F5DDB0' },
  suggestHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  suggestTitle: { fontSize: 14, fontWeight: '800', color: colors.text },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8 },
  suggestName: { flex: 1, fontSize: 14.5, fontWeight: '700', color: colors.text },
  linkBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 14 },
  linkBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  ghostBtn: { paddingVertical: 7, paddingHorizontal: 12 },
  ghostBtnText: { color: colors.textMuted, fontWeight: '700', fontSize: 13 },
  groupLabel: { fontSize: 11, fontWeight: '800', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 },
  listCard: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...shadow.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 12, paddingHorizontal: spacing.md },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowSelected: { backgroundColor: '#EEF3FD' },
  rowIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#EEF3FD', alignItems: 'center', justifyContent: 'center' },
  rowName: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  rowCount: { fontSize: 13, color: colors.textMuted, marginRight: 6 },
  pill: { borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: 10 },
  pillLive: { backgroundColor: '#E7F6EE' },
  pillSoon: { backgroundColor: '#FFF3DD' },
  pillText: { fontSize: 11.5, fontWeight: '800' },
  sidePanel: { width: 400, backgroundColor: colors.surface, borderLeftWidth: 1, borderLeftColor: colors.border },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(10,20,40,0.45)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  editorHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  editorTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  fieldLabel: { fontSize: 11, fontWeight: '800', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: spacing.md, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, backgroundColor: colors.surfaceAlt },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconOption: { width: 38, height: 38, borderRadius: 10, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  iconSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  liveRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.lg, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  liveTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  liveHint: { fontSize: 12.5, color: colors.textMuted, marginTop: 2 },
  orderLink: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.md },
  orderLinkText: { color: colors.accent, fontWeight: '700', fontSize: 13.5 },
  orderList: { marginTop: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surfaceAlt, padding: spacing.sm },
  orderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
  orderIndex: { width: 18, fontSize: 12, fontWeight: '800', color: colors.textMuted },
  orderName: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
});
