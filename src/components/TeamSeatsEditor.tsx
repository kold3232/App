import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { TeamSeats } from '../types';
import { colors, radius, spacing } from '../theme';
import { notify } from '../utils/alert';
import { Button } from './ui';

/** An admin's view of one business's seats, and how many it pays for. */
export function TeamSeatsEditor({ businessId }: { businessId: string }) {
  const { fetchTeamSeats, setPaidSeats } = useApp();
  const [seats, setSeats] = useState<TeamSeats | null>(null);
  const [failed, setFailed] = useState(false);
  const [paid, setPaid] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const found = await fetchTeamSeats(businessId);
    setFailed(!found);
    if (!found) return;
    setSeats(found);
    setPaid(String(found.paid));
  }, [businessId, fetchTeamSeats]);
  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    if (!paid) {
      notify('Enter a number', 'Type 0 if they do not pay for any.');
      return;
    }
    setSaving(true);
    const { error } = await setPaidSeats(businessId, Number(paid));
    setSaving(false);
    if (error) notify('Not saved', error);
    else await load();
  }

  if (!seats) return <Text style={styles.hint}>{failed ? 'Could not load their seats. Go back and open this again.' : 'Loading their seats…'}</Text>;

  const over = seats.used - seats.free - seats.paid;
  return (
    <>
      <Text style={styles.line}>
        {seats.free > 0 ? `${seats.free} free as a founder` : 'No free seats, not a founder'} · {seats.paid} paid · {seats.used} in use
      </Text>
      {over > 0 && (
        <Text style={[styles.hint, { color: colors.danger }]}>
          {over} more in use than they have. Nobody is removed, but they cannot add anyone else.
        </Text>
      )}
      <Text style={styles.label}>Seats they pay for</Text>
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={paid}
          onChangeText={(t) => setPaid(t.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          accessibilityLabel="Seats they pay for"
        />
        <View style={{ width: 90 }}>
          <Button title="Save" variant="outline" onPress={save} loading={saving} />
        </View>
      </View>
      <Text style={styles.hint}>This does not take a payment. Bill the business for these yourself.</Text>
    </>
  );
}

const styles = StyleSheet.create({
  line: { fontSize: 13.5, color: colors.text, marginTop: spacing.sm },
  hint: { fontSize: 12.5, color: colors.textMuted, marginTop: spacing.sm, lineHeight: 18 },
  label: { fontSize: 12.5, fontWeight: '600', color: colors.text, marginTop: spacing.md, marginBottom: 4 },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  input: { flex: 1, minWidth: 0, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.text },
});
