import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { CommissionPlan } from '../types';
import { colors, radius, spacing } from '../theme';
import { notify } from '../utils/alert';
import { isDay, longDay, percent, ratesInWords } from '../utils/commission';
import { Button, Chip } from './ui';

const FOUNDER_PLACES = 20;
type Choice = 'standard' | 'founder' | 'custom';

/** An admin's view of what one business pays: its free month, its rates, and when they end. */
export function CommissionPlanEditor({ businessId, onSaved }: { businessId: string; onSaved: () => void }) {
  const { fetchCommissionPlan, fetchTeamSeats, setCommissionPlan, setBusinessFreeUntil } = useApp();
  const [plan, setPlan] = useState<CommissionPlan | null>(null);
  // Still true after their 12 months of founder rates are up: the free seats stay.
  const [isFounder, setIsFounder] = useState(false);
  const [failed, setFailed] = useState(false);
  const [choice, setChoice] = useState<Choice>('standard');
  const [low, setLow] = useState('');
  const [high, setHigh] = useState('');
  const [until, setUntil] = useState('');
  const [free, setFree] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [found, seats] = await Promise.all([fetchCommissionPlan(businessId), fetchTeamSeats(businessId)]);
    setFailed(!found);
    if (!found) return;
    setPlan(found);
    setIsFounder((seats?.free ?? 0) > 0);
    const now: Choice = found.founder ? 'founder' : found.isStandard ? 'standard' : 'custom';
    setChoice(now);
    setLow(now === 'custom' ? percent(found.rateLow).slice(0, -1) : '');
    setHigh(now === 'custom' ? percent(found.rateHigh).slice(0, -1) : '');
    setUntil(now === 'custom' && found.planUntil ? new Date(found.planUntil).toLocaleDateString('sv-SE', { timeZone: 'Europe/Gibraltar' }) : '');
    setFree(found.ownFreeUntil ? found.ownFreeUntil.slice(0, 10) : '');
  }, [businessId, fetchCommissionPlan, fetchTeamSeats]);
  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    let rates: { low: number; high: number; until?: string } | undefined;
    if (choice === 'custom') {
      rates = { low: Number(low) / 100, high: Number(high) / 100, until: until.trim() || undefined };
      const wrong = (text: string, rate: number) => !text.trim() || !(rate >= 0 && rate <= 0.5);
      if (wrong(low, rates.low) || wrong(high, rates.high)) {
        notify('Check the rates', 'Fill in both, each between 0 and 50.');
        return;
      }
      if (rates.until && !isDay(rates.until)) {
        notify('Check the date', 'Type it like 2028-02-15, or leave it blank for no end.');
        return;
      }
    }
    setSaving(true);
    const { error } = await setCommissionPlan(businessId, choice, rates);
    setSaving(false);
    if (error) {
      notify('Not saved', error);
      return;
    }
    notify('Saved', 'It applies to quotes accepted from now on. Jobs already accepted keep their rate.');
    await load();
    onSaved();
  }

  async function saveFree() {
    const day = free.trim();
    if (day && !isDay(day)) {
      notify('Check the date', 'Type it like 2027-03-15, or leave it blank for the normal month.');
      return;
    }
    const { error } = await setBusinessFreeUntil(businessId, day ? `${day}T00:00:00Z` : null);
    if (error) notify('Not saved', error);
    else await load();
  }

  if (!plan) return <Text style={styles.hint}>{failed ? 'Could not load their rates. Go back and open this again.' : 'Loading their rates…'}</Text>;

  const taken = plan.founders ?? 0;
  return (
    <>
      <Text style={styles.heading}>Free month</Text>
      <Text style={styles.hint}>
        {!plan.launched
          ? 'RockServ has not launched, so nobody pays commission. Set the launch date under Insights.'
          : plan.freeUntil
            ? `Jobs customers ask for before ${longDay(plan.freeUntil)} are free.`
            : 'It starts when they are approved.'}
      </Text>
      {plan.launched && (
        <View style={styles.row}>
          <TextInput
            style={[styles.input, { flex: 1, minWidth: 0 }]}
            value={free}
            onChangeText={setFree}
            placeholder="Different end date, e.g. 2027-03-15"
            placeholderTextColor={colors.textFaint}
          />
          <View style={{ width: 90 }}>
            <Button title="Save" variant="outline" onPress={saveFree} />
          </View>
        </View>
      )}

      <Text style={styles.heading}>Their rate</Text>
      <Text style={styles.hint}>
        Saved: {ratesInWords(plan)}
        {plan.planUntil ? `, until ${longDay(plan.planUntil)}` : plan.founder ? ', for 12 months after their free month' : ''}.
      </Text>
      <View style={styles.chips}>
        <Chip label="Standard 10% / 5%" selected={choice === 'standard'} onPress={() => setChoice('standard')} />
        <Chip label="Founder 8% / 4%" selected={choice === 'founder'} onPress={() => setChoice('founder')} />
        <Chip label="Custom" selected={choice === 'custom'} onPress={() => setChoice('custom')} />
      </View>
      {choice === 'founder' && (
        <Text style={styles.hint}>
          {taken} of {FOUNDER_PLACES} founder places taken. After 12 months they go on to the standard rate by themselves. They also
          get 2 free team seats and the founder badge.
        </Text>
      )}
      {isFounder && choice !== 'founder' && (
        <Text style={styles.hint}>Saving this takes away their 2 free team seats, their badge and their founder place. The agreement promises
          founders the seats for as long as it lasts.</Text>
      )}
      {choice === 'custom' && (
        <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
          {(
            [
              [`% of the first £${plan.threshold.toLocaleString('en-GB')}`, low, setLow, 'e.g. 7.5'],
              ['% of the rest', high, setHigh, 'e.g. 3.5'],
              ['Ends on (blank for no end)', until, setUntil, 'e.g. 2028-02-15'],
            ] as const
          ).map(([label, value, set, example]) => (
            <View key={label}>
              <Text style={styles.label}>{label}</Text>
              <TextInput style={styles.input} value={value} onChangeText={set} placeholder={example} accessibilityLabel={label} placeholderTextColor={colors.textFaint} />
            </View>
          ))}
        </View>
      )}
      <View style={{ marginTop: spacing.sm }}>
        <Button title="Save rate" onPress={save} loading={saving} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: spacing.md },
  hint: { fontSize: 12.5, color: colors.textMuted, marginTop: 4, lineHeight: 18 },
  label: { fontSize: 12.5, fontWeight: '600', color: colors.text, marginBottom: 4 },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  input: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.text },
});
