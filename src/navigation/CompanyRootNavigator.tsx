import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import ListingEditorScreen from '../screens/company/ListingEditorScreen';
import TeamScreen from '../screens/company/TeamScreen';
import OpeningHoursScreen from '../screens/company/OpeningHoursScreen';
import PaymentsScreen from '../screens/company/PaymentsScreen';
import VerificationScreen from '../screens/company/VerificationScreen';
import { colors } from '../theme';
import { useDesktopGutter } from '../lib/layout';
import CompanyNavigator from './CompanyNavigator';
import { HeaderBackButton } from './HeaderBackButton';
import { CompanyStackParamList } from './types';

const Stack = createNativeStackNavigator<CompanyStackParamList>();

export default function CompanyRootNavigator() {
  // Full-page screens opened from the tabs (listing editor, team...) get the
  // same centred column on a computer. The tabs bring their own.
  const gutter = useDesktopGutter();
  // Real visibility to customers is gated by Supabase admin approval
  // (see the businesses.is_approved column) — any authenticated business
  // account goes straight to their dashboard.
  return (
    <Stack.Navigator
      initialRouteName="CompanyTabs"
      screenOptions={({ navigation }) => ({
        contentStyle: gutter ? { paddingHorizontal: gutter, backgroundColor: colors.surfaceAlt } : undefined,
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        // See BrowseNavigator: a headerLeft that renders null still allocates
        // an empty native bar button, which iOS 26+ draws as a dead circle.
        headerLeft: navigation.canGoBack() ? () => <HeaderBackButton /> : undefined,
      })}
    >
      <Stack.Screen name="CompanyTabs" component={CompanyNavigator} options={{ headerShown: false, contentStyle: undefined }} />
      <Stack.Screen
        name="ListingEditor"
        component={ListingEditorScreen}
        options={({ route }) => ({ title: route.params?.listingId ? 'Edit listing' : 'New listing' })}
      />
      <Stack.Screen name="Team" component={TeamScreen} options={{ title: 'Your team' }} />
      <Stack.Screen name="Verification" component={VerificationScreen} options={{ title: 'Verification' }} />
      <Stack.Screen name="Payments" component={PaymentsScreen} options={{ title: 'Payments' }} />
      <Stack.Screen name="OpeningHours" component={OpeningHoursScreen} options={{ title: 'Opening hours' }} />
    </Stack.Navigator>
  );
}
