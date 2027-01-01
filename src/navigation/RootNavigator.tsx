import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { useBrowserBack } from '../lib/useBrowserBack';
import { usePushTaps } from '../lib/usePushTaps';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { colors } from '../theme';
import { DesktopAuthShell } from '../components/DesktopAuthShell';
import AdminNavigator from './AdminNavigator';
import CompanyRootNavigator from './CompanyRootNavigator';
import CustomerNavigator from './CustomerNavigator';
import EmployeeNavigator from './EmployeeNavigator';
import AccountScreen from '../screens/AccountScreen';
import LegalConsentScreen from '../screens/legal/LegalConsentScreen';
import AdminLoginScreen from '../screens/admin/AdminLoginScreen';
import ResetPasswordScreen from '../screens/auth/ResetPasswordScreen';

const navigationRef = createNavigationContainerRef();

export default function RootNavigator() {
  const { isReady, hasAcceptedLegal, accountMustAcceptLegal, mode, authEmail, isAdminAuthenticated, customerProfile, businessAccount, myEmployment, passwordRecovery, authLoading, customerAccessGranted, setMode } =
    useApp();
  useBrowserBack(navigationRef);
  usePushTaps(navigationRef, mode, isReady && !authLoading, () => setMode('admin'));

  if (!isReady || authLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  return (
    <NavigationContainer ref={navigationRef}>
      {/* A recovery link signs the account in, so this has to come before
          every other branch — otherwise tapping the email would drop someone
          straight into the app without setting a password. */}
      {passwordRecovery ? (
        <DesktopAuthShell><ResetPasswordScreen /></DesktopAuthShell>
      ) : mode === 'company' && businessAccount ? (
        <CompanyRootNavigator />
      ) : mode === 'employee' && myEmployment ? (
        <EmployeeNavigator />
      ) : mode === 'admin' ? (
        // Only reached signed out by tapping an admin alert. Otherwise admins
        // log in like everybody else, and Admin appears on their Account page.
        isAdminAuthenticated ? <AdminNavigator /> : <DesktopAuthShell><AdminLoginScreen /></DesktopAuthShell>
      ) : customerAccessGranted || customerProfile ? (
        // Everybody else lands on Browse, logged in or not. An account is
        // asked for only when they send a request (see SignUpSheet).
        <CustomerNavigator />
      ) : (
        // Customers are not let in yet, so there is nothing to browse: only the
        // page where businesses and their teams log in, and a code can be used.
        <DesktopAuthShell><AccountScreen standalone /></DesktopAuthShell>
      )}
      {/* An account that has not agreed to the current terms: a second one on
          this phone, or any of them after the terms change. Agreeing is part of
          logging in and signing up, so it is not asked before looking around.
          On top rather than instead, so whatever was half filled in
          underneath is still there afterwards. */}
      {!passwordRecovery && !!authEmail && (!hasAcceptedLegal || accountMustAcceptLegal) && (
        <View style={StyleSheet.absoluteFill}>
          <DesktopAuthShell><LegalConsentScreen /></DesktopAuthShell>
        </View>
      )}
    </NavigationContainer>
  );
}
