import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useIsDesktop } from '../lib/layout';
import { colors, radius, spacing } from '../theme';
import { AccountForm } from './AccountForm';

/**
 * Sign-up shown over the app at the moment it is needed (sending a first
 * request), so customers can look around first. Closes itself once the
 * account exists; the screen underneath carries on from there.
 */
export function SignUpSheet({ visible, onClose, intro }: { visible: boolean; onClose: () => void; intro?: string }) {
  const isDesktop = useIsDesktop();
  const content = (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl * 2 }} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.title}>Your account</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={colors.text} />
          </Pressable>
        </View>
        <Text style={styles.intro}>{intro ?? 'Businesses use these details to get back to you.'}</Text>
        <AccountForm side="customer" inSheet />
      </ScrollView>
    </KeyboardAvoidingView>
  );
  return (
    <Modal visible={visible} animationType="slide" transparent={isDesktop} onRequestClose={onClose}>
      {isDesktop ? (
        <View style={styles.backdrop}>
          <View style={styles.window}>{content}</View>
        </View>
      ) : (
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.surfaceAlt }}>{content}</SafeAreaView>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  intro: { fontSize: 13.5, color: colors.textMuted, lineHeight: 19, marginTop: 4, marginBottom: spacing.md },
  backdrop: { flex: 1, backgroundColor: 'rgba(10,20,40,0.5)', alignItems: 'center', justifyContent: 'center' },
  window: { width: 520, maxWidth: '92%', height: '88%', borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
});
