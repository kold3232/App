import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius, spacing } from '../theme';
import { ON_REQUEST, priceText, readPrice, typePrice } from '../utils/servicePrice';

/**
 * The price of a service already on a listing, to change or clear. Clearing it
 * means "On request". Half a price, like a lone full stop, comes back as NaN so
 * the listing can't be saved with it.
 */
export function PriceBox({ service, value, onChange }: { service: string; value: number | null; onChange: (price: number | null) => void }) {
  const [typed, setTyped] = useState(priceText(value));

  // The listing can be reloaded underneath; what is being typed is left alone.
  useEffect(() => {
    setTyped((now) => (Object.is(readPrice(now) ?? (now ? NaN : null), value) ? now : priceText(value)));
  }, [value]);

  return (
    <View style={styles.row}>
      <Text style={styles.label}>Price from £</Text>
      <TextInput
        style={styles.input}
        value={typed}
        onChangeText={(v) => {
          const next = typePrice(typed, v);
          setTyped(next);
          const price = readPrice(next);
          onChange(price === undefined ? NaN : price);
        }}
        keyboardType="decimal-pad"
        accessibilityLabel={`Price of ${service} in pounds, optional`}
        selectionColor={colors.primary}
      />
      {typed === '' && <Text style={styles.onRequest}>{ON_REQUEST}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  label: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  input: {
    width: 96,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    fontSize: 14,
  },
  onRequest: { fontSize: 13, color: colors.textMuted },
});
