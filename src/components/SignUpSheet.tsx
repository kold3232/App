import React from 'react';
import { Modal, SafeAreaView, StyleSheet, View } from 'react-native';
import CustomerSignUpScreen from '../screens/customer/CustomerSignUpScreen';
import { useIsDesktop } from '../lib/layout';
import { colors, radius } from '../theme';

/**
 * Sign-up shown over the app at the moment it is needed (sending a first
 * request), so customers can look around first. Closes itself once the
 * account exists; the screen underneath carries on from there.
 */
export function SignUpSheet({ visible, onClose, intro }: { visible: boolean; onClose: () => void; intro?: string }) {
  const isDesktop = useIsDesktop();
  return (
    <Modal visible={visible} animationType="slide" transparent={isDesktop} onRequestClose={onClose}>
      {isDesktop ? (
        <View style={styles.backdrop}>
          <View style={styles.window}>
            <CustomerSignUpScreen onCancel={onClose} intro={intro} />
          </View>
        </View>
      ) : (
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.surfaceAlt }}>
          <CustomerSignUpScreen onCancel={onClose} intro={intro} />
        </SafeAreaView>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(10,20,40,0.5)', alignItems: 'center', justifyContent: 'center' },
  window: { width: 520, maxWidth: '92%', height: '88%', borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
});
