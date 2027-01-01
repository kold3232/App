import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { fetchOffersChoice, setOffersChoice } from '../lib/offers';
import { supabase } from '../lib/supabase';
import { colors, radius, shadow, spacing } from '../theme';
import { notify } from '../utils/alert';

/** Turning offers from RockServ on or off. Job alerts are not affected. */
export function OffersSwitch() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let current = true;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const choice = data.session ? await fetchOffersChoice(data.session.user.id) : null;
      if (current) setOn(choice);
    })();
    return () => {
      current = false;
    };
  }, []);

  async function change(next: boolean) {
    setOn(next);
    if (!(await setOffersChoice(next))) {
      setOn(!next);
      notify('Not saved', 'Check your connection and try again.');
    }
  }

  // Not known yet, so there is nothing true to show.
  if (on === null) return null;
  return (
    <View style={styles.box}>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Offers and news from RockServ</Text>
        <Text style={styles.hint}>On your phone, now and then. You get job alerts either way.</Text>
      </View>
      <Switch
        value={on}
        onValueChange={change}
        trackColor={{ false: colors.border, true: colors.primary }}
        accessibilityLabel="Offers and news from RockServ"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    ...shadow.card,
  },
  title: { fontSize: 15, fontWeight: '600', color: colors.text },
  hint: { fontSize: 12.5, color: colors.textMuted, lineHeight: 18, marginTop: 2 },
});
