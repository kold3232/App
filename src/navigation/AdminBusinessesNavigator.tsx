import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { useApp } from '../context/AppContext';
import AdminBusinessDetailScreen from '../screens/admin/AdminBusinessDetailScreen';
import AdminBusinessesListScreen from '../screens/admin/AdminBusinessesListScreen';
import AdminNoticeScreen from '../screens/admin/AdminNoticeScreen';
import ListingEditorScreen from '../screens/company/ListingEditorScreen';
import { colors } from '../theme';
import { HeaderBackButton } from './HeaderBackButton';
import { AdminBusinessesStackParamList } from './types';

const Stack = createNativeStackNavigator<AdminBusinessesStackParamList>();

export default function AdminBusinessesNavigator() {
  const { adminBusinesses } = useApp();

  return (
    <Stack.Navigator
      screenOptions={({ navigation }) => ({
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
      <Stack.Screen name="BusinessesList" component={AdminBusinessesListScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="BusinessDetail"
        component={AdminBusinessDetailScreen}
        options={({ route }) => ({
          title: adminBusinesses.find((b) => b.id === route.params.businessId)?.businessName ?? 'Business',
        })}
      />
      <Stack.Screen name="Notice" component={AdminNoticeScreen} options={{ title: 'Send a notification' }} />
      {/* The business's own listing editor, opened by an admin on their behalf. */}
      <Stack.Screen
        name="ListingEditor"
        component={ListingEditorScreen}
        options={({ route }) => ({ title: route.params?.listingId ? 'Edit listing' : 'New listing' })}
      />
    </Stack.Navigator>
  );
}

