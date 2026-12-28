import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useIsDesktop } from '../lib/layout';
import { colors, radius, spacing } from '../theme';

const POINTS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'shield-checkmark-outline', text: 'Every business is checked by RockServ before it goes live' },
  { icon: 'chatbubbles-outline', text: 'Quotes, chat and bookings in one place' },
  { icon: 'card-outline', text: 'Pay securely by card through Stripe' },
];

/**
 * Sign-in, sign-up and the other screens before someone is in the app. On a
 * computer they sit in a form column next to a RockServ brand panel, like a
 * normal website login. On a phone this renders the screen untouched.
 */
export function DesktopAuthShell({ children }: { children: React.ReactNode }) {
  const isDesktop = useIsDesktop();
  if (!isDesktop) return <>{children}</>;

  return (
    <View style={styles.page}>
      <LinearGradient colors={['#0B1730', '#13275A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.brand}>
        <View style={styles.brandInner}>
          <LinearGradient colors={['#F4F5F8', '#DDE1EA']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.logoCard}>
            <Image source={require('../../assets/logo-transparent.png')} style={styles.logo} resizeMode="contain" />
          </LinearGradient>
          <Text style={styles.headline}>Trusted local tradespeople in Gibraltar.</Text>
          <View style={styles.points}>
            {POINTS.map((p) => (
              <View key={p.text} style={styles.point}>
                <View style={styles.pointIcon}>
                  <Ionicons name={p.icon} size={18} color={colors.accent} />
                </View>
                <Text style={styles.pointText}>{p.text}</Text>
              </View>
            ))}
          </View>
        </View>
      </LinearGradient>
      <View style={styles.formSide}>
        <View style={styles.formColumn}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, flexDirection: 'row', backgroundColor: colors.surfaceAlt },
  brand: { width: '42%', maxWidth: 560, justifyContent: 'center', paddingHorizontal: spacing.xl * 1.5 },
  brandInner: { maxWidth: 420 },
  logoCard: { alignSelf: 'flex-start', borderRadius: radius.lg, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  logo: { width: 190, height: 50 },
  headline: { color: colors.textInverse, fontSize: 30, fontWeight: '800', lineHeight: 38, marginTop: spacing.xl },
  points: { marginTop: spacing.xl, gap: spacing.md },
  point: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pointIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(79,163,247,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointText: { color: '#C7D2E8', fontSize: 15, flex: 1, lineHeight: 21 },
  formSide: { flex: 1, alignItems: 'center' },
  formColumn: { flex: 1, width: '100%', maxWidth: 520 },
});
