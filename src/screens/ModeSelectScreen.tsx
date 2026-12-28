import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
// Not react-native's own SafeAreaView: that one throws away `padding`, which
// left the buttons touching the edges of the screen.
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../components/ui';
import { useApp } from '../context/AppContext';
import { colors, radius, spacing } from '../theme';
import { useIsDesktop } from '../lib/layout';

export default function ModeSelectScreen() {
  const { setMode } = useApp();
  const isDesktop = useIsDesktop();

  // On a computer: a landing page with the pitch on the left and the three
  // ways in on the right, instead of a phone screen stretched across a monitor.
  if (isDesktop) {
    return (
      <View style={desk.page}>
        <View style={desk.row}>
          <View style={desk.left}>
            <LinearGradient colors={['#F4F5F8', '#DDE1EA']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={desk.logoCard}>
              <Image source={require('../../assets/logo-transparent.png')} style={desk.logo} resizeMode="contain" />
            </LinearGradient>
            <Text style={desk.headline}>Find trusted local tradespeople in Gibraltar, fast.</Text>
            <Text style={desk.sub}>
              Get quotes, chat, book and pay vetted local businesses, all in one place.
            </Text>
            <View style={styles.footerRow}>
              <View style={styles.footerDot} />
              <Text style={styles.footer}>Currently serving Gibraltar only</Text>
            </View>
          </View>
          <View style={desk.card}>
            <Text style={desk.cardTitle}>How are you using RockServ?</Text>
            <View style={{ height: spacing.md }} />
            <Button title="I need a service" onPress={() => setMode('customer')} />
            <View style={{ height: spacing.sm }} />
            <Button title="I run a business" onPress={() => setMode('company')} variant="accent" />
            <View style={{ height: spacing.sm }} />
            <Button title="I work for a business" onPress={() => setMode('employee')} variant="outline" />
            <Text style={desk.hint}>You can switch between these anytime from your profile.</Text>
          </View>
        </View>
        <Pressable onPress={() => setMode('admin')} hitSlop={12} style={desk.adminWrap}>
          <Text style={styles.adminLink}>RockServ team? Admin sign-in</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* The only dark screen in the app — everything else is light. */}
      <StatusBar style="light" />
      <View style={styles.hero}>
        <View style={styles.logoGlow}>
          <LinearGradient colors={['#F4F5F8', '#DDE1EA']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.logoCard}>
            <Image source={require('../../assets/logo-transparent.png')} style={styles.logo} resizeMode="contain" />
          </LinearGradient>
        </View>
        <Text style={styles.subtitle}>Find trusted local tradespeople in Gibraltar, fast.</Text>
      </View>

      <View style={styles.actions}>
        <Button title="I need a service" onPress={() => setMode('customer')} />
        <View style={{ height: spacing.sm }} />
        <Button title="I run a business" onPress={() => setMode('company')} variant="accent" />
        <View style={{ height: spacing.sm }} />
        <Button title="I work for a business" onPress={() => setMode('employee')} variant="outline" />
        <Text style={styles.hint}>You can switch between these anytime from your profile.</Text>
      </View>

      <View style={styles.footerRow}>
        <View style={styles.footerDot} />
        <Text style={styles.footer}>Currently serving Gibraltar only</Text>
      </View>
      <Pressable onPress={() => setMode('admin')} hitSlop={12}>
        <Text style={styles.adminLink}>RockServ team? Admin sign-in</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, justifyContent: 'space-between', padding: spacing.lg },
  hero: { alignItems: 'center', marginTop: spacing.xl * 2 },
  logoGlow: {
    borderRadius: 32,
    shadowColor: '#DDE1EA',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 28,
    elevation: 8,
  },
  logoCard: {
    borderRadius: 32,
    paddingHorizontal: spacing.xl * 1.4,
    paddingVertical: spacing.xl,
  },
  logo: { width: 230, height: 61 },
  subtitle: {
    fontSize: 15,
    color: '#A9B8D6',
    marginTop: spacing.lg,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
    lineHeight: 21,
  },
  actions: { paddingBottom: spacing.lg, alignSelf: 'center', width: '100%', maxWidth: 340 },
  hint: { color: '#7C8BAE', fontSize: 12, textAlign: 'center', marginTop: spacing.md },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm, gap: 6 },
  footerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  footer: { textAlign: 'center', color: '#64749B', fontSize: 12, fontWeight: '600' },
  adminLink: { textAlign: 'center', color: '#4A5A85', fontSize: 11.5, marginTop: spacing.md, textDecorationLine: 'underline' },
});

const desk = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center', padding: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 1080, gap: spacing.xl * 2 },
  left: { flex: 1, alignItems: 'flex-start' },
  logoCard: { borderRadius: 28, paddingHorizontal: spacing.xl, paddingVertical: spacing.lg },
  logo: { width: 220, height: 58 },
  headline: { color: colors.textInverse, fontSize: 44, fontWeight: '800', lineHeight: 52, marginTop: spacing.xl, maxWidth: 560 },
  sub: { color: '#A9B8D6', fontSize: 18, lineHeight: 27, marginTop: spacing.md, marginBottom: spacing.xl, maxWidth: 520 },
  card: {
    width: 400,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
  },
  cardTitle: { color: colors.textInverse, fontSize: 18, fontWeight: '700' },
  hint: { color: '#7C8BAE', fontSize: 12.5, textAlign: 'center', marginTop: spacing.md },
  adminWrap: { position: 'absolute', bottom: spacing.lg },
});
