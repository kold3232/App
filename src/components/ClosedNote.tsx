import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { radius } from '../theme';

/** Tells a customer that a business is closed, so nobody waits up for a reply. */
export function ClosedNote({ title, children, style }: { title: string; children: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.note, style]}>
      <Ionicons name="time-outline" size={18} color="#92400E" />
      <Text style={styles.text}>
        <Text style={{ fontWeight: '800' }}>{title}</Text>
        {'\n'}
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { flexDirection: 'row', gap: 10, backgroundColor: '#FEF3C7', borderRadius: radius.md, padding: 14 },
  text: { flex: 1, fontSize: 13.5, lineHeight: 19, color: '#78350F' },
});
