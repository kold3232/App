import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, Chip, SectionLabel } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { ForgotPasswordLink } from '../../components/ForgotPasswordLink';
import { colors, radius, shadow, spacing } from '../../theme';
import { notify } from '../../utils/alert';
import { MIN_PASSWORD_LENGTH, PASSWORD_RULE, isTooShort } from '../../utils/password';

// On the website a business registers its interest and RockServ calls it back.
// Accounts are still created in the phone app, and existing ones can log in here.
const CAN_SIGN_UP = Platform.OS !== 'web';
const REGISTER_INTEREST_URL = 'https://rockserv.gi/join#business';

export default function BusinessAuthScreen() {
  const { signUpBusiness, signInBusiness, setMode, authEmail } = useApp();
  const addingRoleToExistingAccount = !!authEmail;
  const [mode, setLocalMode] = useState<'signup' | 'login'>(CAN_SIGN_UP ? 'signup' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);

  const canSubmit = addingRoleToExistingAccount
    ? name.trim().length > 0 && phone.trim().length > 0
    : mode === 'login'
      ? email.trim().length > 0 && password.length > 0
      : name.trim().length > 0 && email.trim().length > 0 && password.length >= MIN_PASSWORD_LENGTH && phone.trim().length > 0;

  async function handleSubmit() {
    setLoading(true);
    try {
      if (addingRoleToExistingAccount) {
        const { error } = await signUpBusiness(authEmail!, '', { name: name.trim(), phone: phone.trim() });
        if (error) notify('Could not add business profile', error);
        return;
      }
      if (mode === 'login') {
        const { error } = await signInBusiness(email.trim(), password);
        if (error) notify('Log in failed', error);
      } else {
        const { error, needsEmailConfirmation } = await signUpBusiness(email.trim(), password, {
          name: name.trim(),
          phone: phone.trim(),
        });
        if (error) {
          notify('Sign up failed', error);
        } else if (needsEmailConfirmation) {
          notify('Check your email', 'Confirm your email address, then log in.');
          setLocalMode('login');
        }
      }
    } finally {
      setLoading(false);
    }
  }

  const registerInterest = (
    <Button
      title="Register your interest"
      variant={addingRoleToExistingAccount ? undefined : 'outline'}
      onPress={() => Linking.openURL(REGISTER_INTEREST_URL)}
    />
  );

  // Signed in, but not as a business: on the website there is no form to show.
  if (!CAN_SIGN_UP && addingRoleToExistingAccount) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}>
        <View style={styles.hero}>
          <View style={styles.iconBadge}>
            <Ionicons name="briefcase" size={28} color={colors.textInverse} />
          </View>
          <Text style={styles.title}>Bring your business to RockServ</Text>
          <Text style={styles.subtitle}>
            {`${authEmail} doesn't have a business account yet. Leave your details and we'll call you to get you set up.`}
          </Text>
        </View>
        {registerInterest}
        <Text style={styles.already}>Already spoken to us? Finish setting up in the RockServ iPhone app.</Text>
        <Pressable onPress={() => setMode(null)} hitSlop={12} style={styles.cancel}>
          <Text style={styles.cancelText}>Back</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.container} contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }}>
        <View style={styles.hero}>
          <View style={styles.iconBadge}>
            <Ionicons name="briefcase" size={28} color={colors.textInverse} />
          </View>
          <Text style={styles.title}>Business account</Text>
          <Text style={styles.subtitle}>
            {addingRoleToExistingAccount
              ? `Add a business profile to ${authEmail} so you can list your business and manage requests.`
              : CAN_SIGN_UP
                ? 'Sign up or log in to list your business and manage requests.'
                : 'Log in to manage your requests, calendar and payments.'}
          </Text>
        </View>

        {CAN_SIGN_UP && !addingRoleToExistingAccount && (
          <View style={styles.toggleRow}>
            <Chip label="Sign up" selected={mode === 'signup'} onPress={() => setLocalMode('signup')} />
            <Chip label="Log in" selected={mode === 'login'} onPress={() => setLocalMode('login')} />
          </View>
        )}

        <Card>
          {(addingRoleToExistingAccount || mode === 'signup') && (
            <View style={styles.field}>
              <SectionLabel>Your name</SectionLabel>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="e.g. John Smith"
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.primary}
              />
            </View>
          )}
          {!addingRoleToExistingAccount && (
            <>
              <View style={[styles.field, mode === 'signup' && styles.fieldBorder]}>
                <SectionLabel>Email</SectionLabel>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@business.com"
                  placeholderTextColor={colors.textFaint}
                  selectionColor={colors.primary}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
              </View>
              <View style={[styles.field, styles.fieldBorder]}>
                <SectionLabel>Password</SectionLabel>
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder={mode === 'signup' ? PASSWORD_RULE : 'Your password'}
                  placeholderTextColor={colors.textFaint}
                  selectionColor={colors.primary}
                  secureTextEntry
                />
                {mode === 'signup' && isTooShort(password) && <Text style={styles.tooShort}>{PASSWORD_RULE}, please.</Text>}
              </View>
            </>
          )}
          {(addingRoleToExistingAccount || mode === 'signup') && (
            <View style={[styles.field, styles.fieldBorder]}>
              <SectionLabel>Phone number</SectionLabel>
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="+350 200 00000"
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.primary}
                keyboardType="phone-pad"
              />
            </View>
          )}
        </Card>

        <View style={{ height: spacing.lg }} />
        <Button
          title={addingRoleToExistingAccount ? 'Add business profile' : mode === 'signup' ? 'Create business account' : 'Log in'}
          onPress={handleSubmit}
          disabled={!canSubmit}
          loading={loading}
        />
        {!addingRoleToExistingAccount && mode === 'login' && <ForgotPasswordLink email={email} />}

        {!CAN_SIGN_UP && (
          <View style={styles.newHere}>
            <Text style={styles.newHereTitle}>New to RockServ?</Text>
            <Text style={styles.newHereText}>Leave your name, trade and number, and we'll call you to get you set up.</Text>
            {registerInterest}
          </View>
        )}

        <Pressable onPress={() => setMode(null)} hitSlop={12} style={styles.cancel}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  hero: { alignItems: 'center', marginBottom: spacing.lg },
  iconBadge: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.raised,
  },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, marginTop: spacing.md, textAlign: 'center' },
  subtitle: {
    fontSize: 13.5,
    color: colors.textMuted,
    marginTop: spacing.sm,
    textAlign: 'center',
    lineHeight: 19,
    paddingHorizontal: spacing.sm,
  },
  toggleRow: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'center', marginBottom: spacing.md },
  field: { paddingVertical: spacing.sm },
  fieldBorder: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: 2 },
  input: { fontSize: 15, color: colors.text, marginTop: 6, padding: 0 },
  tooShort: { fontSize: 12.5, color: colors.danger, marginTop: 6 },
  newHere: { marginTop: spacing.xl, paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border },
  newHereTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  newHereText: { fontSize: 13.5, color: colors.textMuted, lineHeight: 19, marginTop: 4, marginBottom: spacing.md },
  already: { fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: spacing.md },
  cancel: { marginTop: spacing.lg, alignSelf: 'center' },
  cancelText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
});
