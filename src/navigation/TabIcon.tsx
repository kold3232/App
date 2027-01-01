import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsWide } from '../lib/layout';
import { colors } from '../theme';

export function TabIcon({
  name,
  focused,
  color,
}: {
  name: keyof typeof Ionicons.glyphMap;
  focused: boolean;
  color: string;
}) {
  const wide = useIsWide();
  return (
    <View style={[styles.wrap, wide && styles.wrapWide, focused && styles.wrapFocused]}>
      <Ionicons name={name} size={wide ? 25 : 20} color={focused ? colors.textInverse : color} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: 40,
    height: 32,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wrapWide: { width: 48, height: 40 },
  wrapFocused: { backgroundColor: colors.primary },
});
