import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LegalSection } from '../data/legalContent';
import { useIsDesktop } from '../lib/layout';
import { colors, radius, shadow, spacing } from '../theme';

export function LegalTextModal({
  visible,
  onClose,
  title,
  lastUpdated,
  sections,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  lastUpdated: string;
  sections: LegalSection[];
}) {
  const isDesktop = useIsDesktop();

  // On a computer: a reading window over the dimmed app, with numbered
  // section cards. Phones keep the full-screen sheet exactly as before.
  if (isDesktop) {
    return (
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.desktopBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
          <View style={styles.desktopWindow}>
            <View style={styles.desktopHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.desktopEyebrow}>RockServ legal</Text>
                <Text style={styles.desktopTitle}>{title}</Text>
                <Text style={styles.desktopUpdated}>Last updated {lastUpdated}</Text>
              </View>
              <Pressable onPress={onClose} hitSlop={12} style={styles.desktopClose}>
                <Ionicons name="close" size={22} color={colors.textInverse} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.desktopContent}>
              {sections.map((section, i) => (
                <View key={section.heading} style={styles.desktopSection}>
                  <View style={styles.desktopNum}>
                    <Text style={styles.desktopNumText}>{String(i + 1).padStart(2, '0')}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.desktopHeading}>{section.heading}</Text>
                    <Text style={styles.desktopBody}>{section.body}</Text>
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={12} style={styles.closeButton}>
            <Ionicons name="close" size={22} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.lastUpdated}>Last updated {lastUpdated}</Text>
          {sections.map((section) => (
            <View key={section.heading} style={styles.section}>
              <Text style={styles.sectionHeading}>{section.heading}</Text>
              <Text style={styles.sectionBody}>{section.body}</Text>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 18, fontWeight: '800', color: colors.text, flex: 1 },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  lastUpdated: { fontSize: 12, color: colors.textMuted, marginBottom: spacing.md },
  section: { marginBottom: spacing.lg },
  sectionHeading: { fontSize: 14.5, fontWeight: '700', color: colors.text, marginBottom: 6 },
  sectionBody: { fontSize: 13.5, color: colors.textMuted, lineHeight: 20 },
  desktopBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11,23,48,0.35)',
    // @ts-ignore web-only style
    backdropFilter: 'blur(6px)',
  },
  desktopWindow: {
    width: '100%',
    maxWidth: 780,
    height: '86%',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.xl,
    overflow: 'hidden',
    ...shadow.raised,
  },
  desktopHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
  },
  desktopEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.6)',
  },
  desktopTitle: { fontSize: 26, fontWeight: '800', color: colors.textInverse, marginTop: 4 },
  desktopUpdated: { fontSize: 12.5, color: 'rgba(255,255,255,0.7)', marginTop: 4 },
  desktopClose: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopContent: { padding: spacing.lg, gap: spacing.sm + 2 },
  desktopSection: {
    flexDirection: 'row',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  desktopNum: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.infoBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopNumText: { fontSize: 13, fontWeight: '800', color: colors.info },
  desktopHeading: { fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 6 },
  desktopBody: { fontSize: 14.5, color: colors.textMuted, lineHeight: 23 },
});
