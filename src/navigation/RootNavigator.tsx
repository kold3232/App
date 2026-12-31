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
import ModeSelectScreen from '../screens/ModeSelectScreen';
import LegalConsentScreen from '../screens/legal/LegalConsentScreen';
import AdminLoginScreen from '../screens/admin/AdminLoginScreen';
import ResetPasswordScreen from '../screens/auth/ResetPasswordScreen';
import CustomerAccessGateScreen from '../screens/customer/CustomerAccessGateScreen';
import BusinessAuthScreen from '../screens/company/BusinessAuthScreen';
import EmployeeAuthScreen from '../screens/employee/EmployeeAuthScreen';

const navigationRef = createNavigationContainerRef();

export default function RootNavigator() {
  const { isReady, hasAcceptedLegal, accountMustAcceptLegal, mode, isAdminAuthenticated, customerProfile, businessAccount, myEmployment, passwordRecovery, authLoading, customerAccessGranted, setMode } =
    useApp();
  useBrowserBack(navigationRef);
  usePushTaps(navigationRef, mode, isReady && !authLoading, () => setMode('admin'));

  if (!isReady || ((mode === 'customer' || mode === 'company' || mode === 'admin' || mode === 'employee') && authLoading)) {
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
      ) : !hasAcceptedLegal ? (
        <DesktopAuthShell><LegalConsentScreen /></DesktopAuthShell>
      ) : mode === 'customer' ? (
        // The code comes before the sign-up screen, but not before an account
        // that already exists — someone already using RockServ as a customer
        // should not be shut out when the gate goes up.
        !customerAccessGranted && !customerProfile ? (
          <DesktopAuthShell><CustomerAccessGateScreen /></DesktopAuthShell>
        ) : (
          // Guests can browse straight away; an account is asked for only when
          // they send a request (see SignUpSheet).
          <CustomerNavigator />
        )
      ) : mode === 'company' ? (
        businessAccount ? <CompanyRootNavigator /> : <DesktopAuthShell><BusinessAuthScreen /></DesktopAuthShell>
      ) : mode === 'employee' ? (
        myEmployment ? <EmployeeNavigator /> : <DesktopAuthShell><EmployeeAuthScreen /></DesktopAuthShell>
      ) : mode === 'admin' ? (
        isAdminAuthenticated ? <AdminNavigator /> : <DesktopAuthShell><AdminLoginScreen /></DesktopAuthShell>
      ) : (
        <ModeSelectScreen />
      )}
      {/* A second account on this phone, which has not accepted for itself.
          On top rather than instead, so whatever was half filled in
          underneath is still there afterwards. */}
      {!passwordRecovery && hasAcceptedLegal && accountMustAcceptLegal && (
        <View style={StyleSheet.absoluteFill}>
          <DesktopAuthShell><LegalConsentScreen /></DesktopAuthShell>
        </View>
      )}
    </NavigationContainer>
  );
}
