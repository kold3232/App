import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { SIDEBAR_WIDTH, useIsWide, useSidebarWidth } from '../lib/layout';
import { colors, radius, spacing } from '../theme';

/**
 * The left-hand menu the website shows on a computer, in place of the phone's
 * bottom tab bar. Same destinations, same icons; it just reads like a web app
 * instead of a phone squeezed into a browser.
 */
export function DesktopSidebar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { authEmail } = useApp();
  const wide = useIsWide();
  const sidebarWidth = useSidebarWidth();

  return (
    <View style={[styles.sidebar, { width: sidebarWidth }]}>
      <View style={styles.brand}>
        <LinearGradient colors={['#F4F5F8', '#DDE1EA']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.logoCard}>
          <Image source={require('../../assets/logo-transparent.png')} style={[styles.logo, wide && { width: 166, height: 44 }]} resizeMode="contain" />
        </LinearGradient>
      </View>

      <View style={styles.items}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const label = typeof options.title === 'string' ? options.title : route.name;
          const icon = options.tabBarIcon?.({ focused, color: focused ? colors.textInverse : '#A9B8D6', size: 20 });

          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="link"
              accessibilityState={focused ? { selected: true } : {}}
              onPress={onPress}
              // react-native-web adds `hovered` to the pressable state.
              style={(state) => [
                styles.item,
                wide && styles.itemWide,
                focused && styles.itemActive,
                !focused && (state as { hovered?: boolean }).hovered && styles.itemHover,
              ]}
            >
              <View style={[styles.iconSlot, wide && { width: 48 }]}>{icon}</View>
              <Text style={[styles.label, wide && { fontSize: 18 }, focused && styles.labelActive]}>{label}</Text>
              {options.tabBarBadge != null && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{String(options.tabBarBadge)}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>

      <View style={styles.footer}>
        {authEmail ? (
          <View style={styles.accountCard}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{authEmail.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.accountLabel}>Signed in</Text>
              <Text style={styles.account} numberOfLines={1}>
                {authEmail}
              </Text>
            </View>
          </View>
        ) : null}
        <View style={styles.footLinks}>
          <Text style={styles.footLink} onPress={() => window.open('/faq', '_blank')}>Help</Text>
          <Text style={styles.footnote}>·</Text>
          <Text style={styles.footLink} onPress={() => window.open('/', '_blank')}>rockserv website</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    width: SIDEBAR_WIDTH,
    backgroundColor: colors.background,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    justifyContent: 'flex-start',
  },
  brand: { alignItems: 'flex-start', marginBottom: spacing.xl, paddingHorizontal: spacing.xs },
  logoCard: { borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  logo: { width: 132, height: 35 },
  items: { gap: 4, flex: 1 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    gap: spacing.sm,
  },
  itemWide: { paddingVertical: 13, gap: 12 },
  itemHover: { backgroundColor: 'rgba(255,255,255,0.06)' },
  itemActive: { backgroundColor: 'rgba(79,163,247,0.16)' },
  iconSlot: { width: 40, alignItems: 'center' },
  label: { color: '#C7D2E8', fontSize: 15, fontWeight: '600', flex: 1 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: '#4FA3F7', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  labelActive: { color: colors.textInverse },
  footer: { paddingHorizontal: spacing.sm, gap: 4 },
  account: { color: '#DCE4F3', fontSize: 12.5, fontWeight: '600' },
  accountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: radius.md,
    padding: 10,
    marginHorizontal: -spacing.xs,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#4FA3F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.textInverse, fontWeight: '800', fontSize: 15 },
  accountLabel: { color: '#7F8FB3', fontSize: 11 },
  footLinks: { flexDirection: 'row', gap: 6, marginTop: 8 },
  footLink: { color: '#8C9BBE', fontSize: 12, fontWeight: '600' },
  footnote: { color: '#64749B', fontSize: 11.5 },
});
