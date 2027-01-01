import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import Constants from 'expo-constants';
import React, { useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AccountForm, AccountSide } from '../components/AccountForm';
import { BusinessTile } from '../components/BusinessCard';
import { BusinessDetailsForm } from '../components/BusinessDetailsForm';
import { CustomerSignUpModal } from '../components/CustomerSignUpModal';
import { DeleteAccountRow } from '../components/DeleteAccountRow';
import { LegalTextModal } from '../components/LegalTextModal';
import { OffersSwitch } from '../components/OffersSwitch';
import { Screen } from '../components/Screen';
import { useApp } from '../context/AppContext';
import { LEGAL_LAST_UPDATED, PRIVACY_SECTIONS, TERMS_SECTIONS } from '../data/legalContent';
import { useIsDesktop } from '../lib/layout';
import { colors, radius, shadow, spacing } from '../theme';
import type { UserMode } from '../types';
import { confirmAction } from '../utils/alert';

const SIDES: { id: UserMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'customer', label: 'Customer', icon: 'person-outline' },
  { id: 'company', label: 'Business', icon: 'briefcase-outline' },
  { id: 'employee', label: 'Team', icon: 'people-outline' },
  { id: 'admin', label: 'Admin', icon: 'lock-closed-outline' },
];

/**
 * The one place for logging in, moving between the customer, business and team
 * sides, and everything about the account. Every side of the app opens this
 * same screen.
 *
 * `standalone` is when it is the whole app: customers are not let in yet, so
 * there is nothing to browse behind it.
 */
export default function AccountScreen({ standalone }: { standalone?: boolean }) {
  const isDesktop = useIsDesktop();
  const {
    mode,
    setMode,
    authEmail,
    customerProfile,
    businessAccount,
    myEmployment,
    isAdminAuthenticated,
    paymentAccount,
    businessLegal,
    myOpeningHours,
    signOut,
  } = useApp();
  const navigation = useNavigation<any>();
  const [picked, setPicked] = useState<AccountSide | null>(null);
  const [sheet, setSheet] = useState<'profile' | 'business' | 'terms' | 'privacy' | null>(null);
  const closeSheet = () => setSheet(null);

  // Until customers are let in, nearly everybody here is a business.
  const side: AccountSide = picked ?? (mode === 'company' || mode === 'employee' ? mode : standalone && !authEmail ? 'company' : 'customer');
  const has: Record<UserMode, boolean> = {
    customer: !!customerProfile,
    company: !!businessAccount,
    employee: !!myEmployment,
    admin: isAdminAuthenticated,
  };

  function choose(next: UserMode) {
    if (next === 'admin' || has[next]) {
      setPicked(null);
      setMode(next);
    } else {
      // Nothing there yet, so offer to set it up without leaving this page.
      setPicked(next);
    }
  }

  const name =
    side === 'company' ? businessAccount?.name : side === 'employee' ? myEmployment?.name : customerProfile?.name;

  const picker = (
    <View style={styles.picker} accessibilityRole="tablist">
      {SIDES.filter((s) => s.id !== 'admin' || isAdminAuthenticated).map((s) => {
        const selected = s.id === side;
        return (
          <Pressable
            key={s.id}
            onPress={() => choose(s.id)}
            accessibilityRole="tab"
            aria-selected={selected}
            style={[styles.pick, selected && styles.pickSelected]}
          >
            <Ionicons name={s.icon} size={20} color={selected ? colors.textInverse : colors.textMuted} />
            <Text style={[styles.pickText, selected && styles.pickTextSelected]} numberOfLines={1}>
              {s.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const body = !authEmail ? (
    <View style={isDesktop && !standalone ? styles.formColumn : undefined}>
      {picker}
      <AccountForm key={side} side={side} />
    </View>
  ) : (
    <View style={isDesktop && !standalone ? styles.cols : undefined}>
      <View style={isDesktop && !standalone ? styles.col : undefined}>
        {picker}
        {has[side] ? (
          <>
            <View style={styles.who}>
              <BusinessTile name={name || authEmail} color={colors.primary} size={48} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.whoName} numberOfLines={1}>{name || authEmail}</Text>
                {name && name !== authEmail ? <Text style={styles.whoEmail} numberOfLines={1}>{authEmail}</Text> : null}
              </View>
            </View>
            {side === 'customer' && (
              <View style={styles.group}>
                <Row first icon="create-outline" label="Your details" onPress={() => setSheet('profile')} />
              </View>
            )}
            {side === 'company' && (
              <View style={styles.group}>
                <Row
                  first
                  icon="business-outline"
                  label="Business details"
                  onPress={() => setSheet('business')}
                  badge={businessLegal === null ? 'Add' : undefined}
                />
                <Row
                  icon="time-outline"
                  label="Opening hours"
                  onPress={() => navigation.navigate('OpeningHours')}
                  badge={myOpeningHours === null ? 'Set up' : undefined}
                />
                <Row icon="people-outline" label="Your team" onPress={() => navigation.navigate('Team')} />
                <Row icon="shield-checkmark-outline" label="Verification" onPress={() => navigation.navigate('Verification')} />
                <Row
                  icon="card-outline"
                  label="Payments"
                  onPress={() => navigation.navigate('Payments')}
                  badge={paymentAccount.chargesEnabled ? 'Connected' : 'Set up'}
                  badgeGood={paymentAccount.chargesEnabled}
                />
              </View>
            )}
          </>
        ) : (
          <AccountForm key={side} side={side} />
        )}
      </View>
      <View style={isDesktop && !standalone ? styles.col : undefined}>
        <View style={[styles.group, isDesktop && !standalone && { marginTop: 0 }]}>
          <Row first icon="document-text-outline" label="Terms of Service" onPress={() => setSheet('terms')} />
          <Row icon="lock-closed-outline" label="Privacy Policy" onPress={() => setSheet('privacy')} />
          <Row
            danger
            icon="log-out-outline"
            label="Log out"
            onPress={() => confirmAction('Log out', 'You will need to log in again to see your jobs and messages.', 'Log out', signOut)}
          />
        </View>
        {side !== 'employee' && <OffersSwitch />}
        <Text style={styles.version}>RockServ · version {Constants.expoConfig?.version ?? ''}</Text>
        <DeleteAccountRow />
      </View>
    </View>
  );

  return (
    <Screen bottom={standalone}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.titleRow}>
            {mode === 'employee' && has.employee && (
              <Pressable onPress={() => navigation.goBack()} hitSlop={12} accessibilityLabel="Back to my jobs">
                <Ionicons name="chevron-back" size={24} color={colors.text} />
              </Pressable>
            )}
            {standalone && !isDesktop ? (
              <Image source={require('../../assets/logo-transparent.png')} style={styles.logo} resizeMode="contain" />
            ) : (
              <Text style={styles.title}>Account</Text>
            )}
          </View>
          {body}
        </ScrollView>
      </KeyboardAvoidingView>

      <CustomerSignUpModal key={customerProfile?.id} visible={sheet === 'profile'} onClose={closeSheet} />
      <Modal
        visible={sheet === 'business'}
        transparent={isDesktop}
        animationType={isDesktop ? 'fade' : 'slide'}
        onRequestClose={closeSheet}
      >
        <View style={isDesktop ? styles.detailsBackdrop : { flex: 1 }}>
          <View style={isDesktop ? styles.detailsWindow : { flex: 1 }}>
            <SafeAreaProvider>
              <SafeAreaView style={styles.details}>
                <Text style={styles.detailsTitle}>Business details</Text>
                <BusinessDetailsForm onSaved={closeSheet} onCancel={closeSheet} />
              </SafeAreaView>
            </SafeAreaProvider>
          </View>
        </View>
      </Modal>
      <LegalTextModal
        visible={sheet === 'terms' || sheet === 'privacy'}
        onClose={closeSheet}
        title={sheet === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
        lastUpdated={LEGAL_LAST_UPDATED}
        sections={sheet === 'privacy' ? PRIVACY_SECTIONS : TERMS_SECTIONS}
      />
    </Screen>
  );
}

function Row({
  icon,
  label,
  badge,
  badgeGood,
  danger,
  first,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  badge?: string;
  badgeGood?: boolean;
  danger?: boolean;
  first?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={({ pressed }) => [styles.row, !first && styles.rowDivider, pressed && { opacity: 0.7 }]} onPress={onPress}>
      <View style={[styles.rowIcon, danger && { backgroundColor: colors.dangerBg }]}>
        <Ionicons name={icon} size={17} color={danger ? colors.danger : colors.info} />
      </View>
      <Text style={[styles.rowText, danger && { color: colors.danger }]}>{label}</Text>
      {badge ? <Text style={[styles.rowBadge, badgeGood && styles.rowBadgeGood]}>{badge}</Text> : null}
      {!danger && <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.lg },
  title: { fontSize: 25, fontWeight: '800', color: colors.text, letterSpacing: -0.2 },
  logo: { width: 190, height: 50, marginHorizontal: 'auto', marginTop: spacing.lg },
  cols: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg },
  col: { flex: 1, minWidth: 0 },
  formColumn: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  picker: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    marginBottom: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    ...shadow.card,
  },
  pick: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: radius.md },
  pickSelected: { backgroundColor: colors.primary },
  pickText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  pickTextSelected: { color: colors.textInverse },
  who: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    ...shadow.card,
  },
  whoName: { fontSize: 17, fontWeight: '800', color: colors.primary },
  whoEmail: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  group: { marginTop: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: spacing.md, ...shadow.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowIcon: { width: 32, height: 32, borderRadius: 9, backgroundColor: colors.infoBg, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
  rowBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.danger,
    backgroundColor: colors.dangerBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  rowBadgeGood: { color: colors.success, backgroundColor: colors.successBg },
  version: { fontSize: 12, color: colors.textFaint, textAlign: 'center', marginTop: spacing.lg },
  details: { flex: 1, backgroundColor: colors.surfaceAlt },
  detailsBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(10,20,40,0.45)' },
  // No flex here: it would squash the window to nothing.
  detailsWindow: { width: 520, maxWidth: '100%', height: 640, maxHeight: '90%', borderRadius: radius.lg, overflow: 'hidden' },
  detailsTitle: { fontSize: 20, fontWeight: '800', color: colors.primary, paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
});
