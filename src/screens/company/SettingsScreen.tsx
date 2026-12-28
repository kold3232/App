import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import Constants from 'expo-constants';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { BusinessDetailsForm } from '../../components/BusinessDetailsForm';
import { DeleteAccountRow } from '../../components/DeleteAccountRow';
import { LegalTextModal } from '../../components/LegalTextModal';
import { BusinessTile } from '../../components/BusinessCard';
import { LEGAL_LAST_UPDATED, PRIVACY_SECTIONS, TERMS_SECTIONS } from '../../data/legalContent';
import { useApp } from '../../context/AppContext';
import { colors, radius, shadow, spacing } from '../../theme';
import { confirmAction } from '../../utils/alert';
import { useIsDesktop } from '../../lib/layout';

export default function SettingsScreen() {
  // On a computer the page fills the width in two columns, like the rest
  // of the web app. Phones keep the single list.
  const isDesktop = useIsDesktop();
  const col = isDesktop ? styles.col : undefined;
  const { setMode, businessAccount, signOutBusiness, paymentAccount, businessLegal } = useApp();
  const navigation = useNavigation<any>();
  const [showDetails, setShowDetails] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);

  function handleSwitchToCustomer() {
    confirmAction(
      'Switch to customer mode',
      'You will see the customer app instead of your business dashboard.',
      'Switch',
      () => setMode('customer')
    );
  }

  function handleLogOut() {
    confirmAction('Log out', 'You will need to log in again to manage your business.', 'Log out', signOutBusiness);
  }

  type RowProps = { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; right?: React.ReactNode; onPress: () => void; first?: boolean };
  function Row({ icon, label, right, onPress, first }: RowProps) {
    return (
      <Pressable style={({ pressed }) => [styles.row, !first && styles.rowDivider, pressed && { opacity: 0.7 }]} onPress={onPress}>
        <View style={styles.rowIcon}>
          <Ionicons name={icon} size={17} color={colors.info} />
        </View>
        <Text style={styles.rowText}>{label}</Text>
        <View style={styles.rowRight}>
          {right}
          <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
        </View>
      </Pressable>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}>
        <Text style={styles.title}>Settings</Text>

        <View style={isDesktop ? styles.cols : undefined}>
        <View style={col}>

        <View style={styles.accountCard}>
          <BusinessTile name={businessAccount?.name ?? 'RockServ'} color={colors.primary} size={52} />
          <View style={{ flex: 1 }}>
            <Text style={styles.accountName} numberOfLines={1}>{businessAccount?.name ?? 'Your business'}</Text>
            {businessAccount?.email ? <Text style={styles.accountEmail} numberOfLines={1}>{businessAccount.email}</Text> : null}
            <View style={styles.locationRow}>
              <Ionicons name="location-outline" size={12} color={colors.textMuted} />
              <Text style={styles.accountEmail}>Gibraltar</Text>
            </View>
          </View>
        </View>

        <Text style={styles.groupLabel}>Business</Text>
        <View style={styles.group}>
          <Row
            first
            icon="business-outline"
            label="Business details"
            onPress={() => setShowDetails(true)}
            right={businessLegal === null ? <Text style={styles.rowBadge}>Add</Text> : undefined}
          />
          <Row icon="people-outline" label="Your team" onPress={() => navigation.navigate('Team')} />
          <Row icon="shield-checkmark-outline" label="Verification" onPress={() => navigation.navigate('Verification')} />
          <Row
            icon="card-outline"
            label="Payments"
            onPress={() => navigation.navigate('Payments')}
            right={
              paymentAccount.chargesEnabled ? (
                <Text style={[styles.rowBadge, styles.rowBadgeGood]}>Connected</Text>
              ) : (
                <Text style={styles.rowBadge}>Set up</Text>
              )
            }
          />
        </View>

        </View>
        <View style={col}>
        <Text style={[styles.groupLabel, isDesktop && { marginTop: 0 }]}>Legal</Text>
        <View style={styles.group}>
          <Row first icon="document-text-outline" label="Terms of Service" onPress={() => setShowTerms(true)} />
          <Row icon="lock-closed-outline" label="Privacy Policy" onPress={() => setShowPrivacy(true)} />
        </View>

        <View style={[styles.group, { marginTop: spacing.lg }]}>
          <Row first icon="swap-horizontal-outline" label="Switch to customer mode" onPress={handleSwitchToCustomer} />
          <Row icon="home-outline" label="Back to start" onPress={() => setMode(null)} />
          <Pressable style={({ pressed }) => [styles.row, styles.rowDivider, pressed && { opacity: 0.7 }]} onPress={handleLogOut}>
            <View style={[styles.rowIcon, { backgroundColor: colors.dangerBg }]}>
              <Ionicons name="log-out-outline" size={17} color={colors.danger} />
            </View>
            <Text style={[styles.rowText, { color: colors.danger }]}>Log out</Text>
          </Pressable>
        </View>

        <Text style={styles.version}>RockServ · version {Constants.expoConfig?.version ?? ''}</Text>
        <DeleteAccountRow />
        </View>
        </View>
      </ScrollView>

      <Modal visible={showDetails} transparent={isDesktop} animationType={isDesktop ? 'fade' : 'slide'} onRequestClose={() => setShowDetails(false)}>
        <View style={isDesktop ? styles.detailsBackdrop : { flex: 1 }}>
          <View style={isDesktop ? styles.detailsWindow : { flex: 1 }}>
          <SafeAreaProvider>
            <SafeAreaView style={styles.container}>
              <Text style={styles.detailsTitle}>Business details</Text>
              <BusinessDetailsForm onSaved={() => setShowDetails(false)} onCancel={() => setShowDetails(false)} />
            </SafeAreaView>
          </SafeAreaProvider>
          </View>
        </View>
      </Modal>

      <LegalTextModal
        visible={showTerms}
        onClose={() => setShowTerms(false)}
        title="Terms of Service"
        lastUpdated={LEGAL_LAST_UPDATED}
        sections={TERMS_SECTIONS}
      />
      <LegalTextModal
        visible={showPrivacy}
        onClose={() => setShowPrivacy(false)}
        title="Privacy Policy"
        lastUpdated={LEGAL_LAST_UPDATED}
        sections={PRIVACY_SECTIONS}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  cols: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg },
  col: { flex: 1, minWidth: 0 },
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  title: { fontSize: 25, fontWeight: '800', color: colors.primary, letterSpacing: -0.2 },
  detailsBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(10,20,40,0.45)' },
  // No flex here: it would squash the window to nothing.
  detailsWindow: { width: 520, maxWidth: '100%', height: 640, maxHeight: '90%', borderRadius: radius.lg, overflow: 'hidden' },
  detailsTitle: { fontSize: 20, fontWeight: '800', color: colors.primary, paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  accountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    ...shadow.card,
  },
  accountName: { fontSize: 17, fontWeight: '800', color: colors.primary },
  accountEmail: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  groupLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    marginLeft: 4,
  },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: spacing.md, ...shadow.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: colors.infoBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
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
});
