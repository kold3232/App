import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { ChatModal } from '../../components/ChatModal';
import { EmptyState } from '../../components/ui';
import { Screen } from '../../components/Screen';
import { useApp } from '../../context/AppContext';
import { useIsDesktop } from '../../lib/layout';
import { colors, radius, shadow, spacing } from '../../theme';
import { colorFromId } from '../../utils/color';

function initials(name: string): string {
  const words = name.replace(/[^a-zA-Z ]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function shortTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
  const days = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (days < 7) return d.toLocaleDateString('en-GB', { weekday: 'short' });
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

type Row = {
  requestId: string;
  name: string;
  subtitle: string;
  preview: string;
  time?: string;
  unread: number;
  logo?: string;
  colorId: string;
};

/**
 * Every conversation in one place, newest first, with unread dots. If unread
 * information cannot be loaded it lists the jobs instead, and every chat is one tap away all the same.
 */
export default function MessagesScreen() {
  const isDesktop = useIsDesktop();
  const { requests, chatThreads, chatThreadsAvailable, refreshChatThreads, businessListings } = useApp();
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const [openId, setOpenId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      refreshChatThreads();
    }, [refreshChatThreads])
  );

  useEffect(() => {
    const id = route.params?.openRequestId;
    if (id) {
      setOpenId(id);
      navigation.setParams({ openRequestId: undefined });
    }
  }, [route.params?.openRequestId, navigation]);

  const rows = useMemo<Row[]>(() => {
    const byId = new Map(requests.map((r) => [r.id, r]));
    const logoFor = (id: string) => businessListings.find((b) => b.id === id)?.coverPhotoUrl;
    if (chatThreadsAvailable) {
      return chatThreads
        .filter((t) => byId.has(t.requestId))
        .map((t) => {
          const r = byId.get(t.requestId)!;
          const mine = t.lastSender === 'customer';
          return {
            requestId: t.requestId,
            name: r.companyName,
            subtitle: r.categoryName,
            preview: (mine ? 'You: ' : '') + t.lastMessageText,
            time: shortTime(t.lastMessageAt),
            unread: t.unread,
            logo: logoFor(r.companyId),
            colorId: r.companyId,
          };
        });
    }
    return requests
      .filter((r) => r.status !== 'declined')
      .map((r) => ({
        requestId: r.id,
        name: r.companyName,
        subtitle: r.categoryName,
        preview: 'Open the chat',
        unread: 0,
        logo: logoFor(r.companyId),
        colorId: r.companyId,
      }));
  }, [requests, chatThreads, chatThreadsAvailable, businessListings]);

  const openRequest = requests.find((r) => r.id === openId) ?? null;

  async function onRefresh() {
    setRefreshing(true);
    await refreshChatThreads();
    setRefreshing(false);
  }

  return (
    <Screen style={styles.container}>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.requestId}
        contentContainerStyle={[styles.list, isDesktop && styles.listDesktop]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        ListHeaderComponent={<Text style={styles.title}>Messages</Text>}
        ListEmptyComponent={
          <EmptyState
            icon="chatbubbles-outline"
            title="No messages yet"
            subtitle="When you ask a business for a quote, your chat with them shows up here."
          />
        }
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        renderItem={({ item, index }) => (
          <Pressable
            onPress={() => setOpenId(item.requestId)}
            style={({ pressed }) => [
              styles.row,
              index === 0 && styles.rowFirst,
              index === rows.length - 1 && styles.rowLast,
              pressed && { backgroundColor: colors.surfaceAlt },
            ]}
          >
            {item.logo ? (
              <Image source={{ uri: item.logo }} style={styles.logo} />
            ) : (
              <View style={[styles.logo, { backgroundColor: colorFromId(item.colorId), alignItems: 'center', justifyContent: 'center' }]}>
                <Text style={styles.logoText}>{initials(item.name)}</Text>
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={styles.topLine}>
                <Text style={[styles.name, item.unread > 0 && styles.bold]} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.time && <Text style={[styles.time, item.unread > 0 && { color: colors.info }]}>{item.time}</Text>}
              </View>
              <View style={styles.topLine}>
                <Text style={[styles.preview, item.unread > 0 && styles.previewUnread]} numberOfLines={1}>
                  {item.preview}
                </Text>
                {item.unread > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{item.unread > 9 ? '9+' : item.unread}</Text>
                  </View>
                ) : (
                  <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                )}
              </View>
              <Text style={styles.subtitle} numberOfLines={1}>{item.subtitle}</Text>
            </View>
          </Pressable>
        )}
      />
      {openRequest && (
        <ChatModal visible request={openRequest} perspective="customer" onClose={() => setOpenId(null)} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  list: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  listDesktop: { paddingHorizontal: spacing.xl },
  title: { fontSize: 28, fontWeight: '800', color: colors.text, marginBottom: spacing.md },
  sep: { height: 1, backgroundColor: colors.border },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
  },
  rowFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  rowLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, ...shadow.card },
  logo: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  logoText: { color: colors.textInverse, fontWeight: '800', fontSize: 15 },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1, fontSize: 15.5, fontWeight: '700', color: colors.text },
  bold: { fontWeight: '800' },
  time: { fontSize: 12, color: colors.textMuted },
  preview: { flex: 1, fontSize: 14, color: colors.textMuted, marginTop: 2 },
  previewUnread: { color: colors.text, fontWeight: '700' },
  subtitle: { fontSize: 12, color: colors.textFaint, marginTop: 2 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.info,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
