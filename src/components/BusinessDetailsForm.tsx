import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { BusinessLegal } from '../types';
import { colors, radius, spacing } from '../theme';
import { Button } from './ui';

/** Who the customer is really hiring. Has to be filled in before a business can send a quote. */
export function BusinessDetailsForm({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const { businessAccount, businessLegal, saveBusinessLegal } = useApp();
  const [form, setForm] = useState<BusinessLegal>({
    legalName: businessLegal?.legalName ?? '',
    address: businessLegal?.address ?? '',
    phone: businessLegal?.phone ?? businessAccount?.phone ?? '',
    email: businessLegal?.email ?? businessAccount?.email ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    const clean: BusinessLegal = {
      legalName: form.legalName.trim(),
      address: form.address.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
    };
    if (clean.legalName.length < 2) return setError('Enter your legal name.');
    if (clean.address.length < 5) return setError('Enter your full address.');
    if (clean.phone.length < 5) return setError('Enter a phone number.');
    if (!/^\S+@\S+$/.test(clean.email)) return setError('Enter an email address.');
    setSaving(true);
    const result = await saveBusinessLegal(clean);
    setSaving(false);
    if (result.error) setError(result.error);
    else onSaved();
  }

  const field = (label: string, key: keyof BusinessLegal, placeholder: string, extra: object = {}) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={form[key]}
        onChangeText={(text) => {
          setError(null);
          setForm((prev) => ({ ...prev, [key]: text }));
        }}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.primary}
        {...extra}
      />
    </View>
  );

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.intro}>
        Customers have to be told who they are hiring before they accept your quote. They see these details then, and not before.
      </Text>
      {field('Legal name', 'legalName', 'Company, or your own full name')}
      {field('Business address', 'address', 'Street, building, Gibraltar', { multiline: true })}
      {field('Phone', 'phone', '+350 200 00000', { keyboardType: 'phone-pad' })}
      {field('Email', 'email', 'you@business.com', { keyboardType: 'email-address', autoCapitalize: 'none', autoCorrect: false })}
      {error && <Text style={styles.error}>{error}</Text>}
      <Button title="Save" onPress={save} loading={saving} />
      <Button title="Cancel" variant="secondary" onPress={onCancel} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  intro: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: '800', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontSize: 15,
    color: colors.text,
  },
  error: { fontSize: 14, fontWeight: '600', color: colors.danger },
});
