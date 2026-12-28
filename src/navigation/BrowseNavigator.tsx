import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { Image, StyleSheet } from 'react-native';
import { CATEGORY_GROUPS } from '../data/categoryGroups';
import { useApp } from '../context/AppContext';
import CategoryGroupScreen from '../screens/customer/CategoryGroupScreen';
import CategoryListScreen from '../screens/customer/CategoryListScreen';
import ComingSoonScreen from '../screens/customer/ComingSoonScreen';
import CompanyDetailScreen from '../screens/customer/CompanyDetailScreen';
import CompanyListScreen from '../screens/customer/CompanyListScreen';
import InstantBookScreen from '../screens/customer/InstantBookScreen';
import RequestQuoteScreen from '../screens/customer/RequestQuoteScreen';
import { colors } from '../theme';
import { useIsDesktop } from '../lib/layout';
import { HeaderBackButton } from './HeaderBackButton';
import { BrowseStackParamList } from './types';

const Stack = createNativeStackNavigator<BrowseStackParamList>();

function BrandTitle() {
  return <Image source={require('../../assets/logo-transparent.png')} style={brandStyles.logo} resizeMode="contain" />;
}

const brandStyles = StyleSheet.create({
  logo: { width: 106, height: 28 },
});

export default function BrowseNavigator() {
  const { categories, businessListings } = useApp();
  // The sidebar already carries the logo on a computer, so the home screen
  // drops its logo bar there.
  const isDesktop = useIsDesktop();

  return (
    <Stack.Navigator
      screenOptions={({ navigation }) => ({
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        // Only hand over a headerLeft when there is somewhere to go back to.
        // Supplying one that renders null still allocates a native bar button
        // with no content, which iOS 26+ draws as an empty circular glass
        // pill — a dead button sitting on the stack's root screen.
        headerLeft: navigation.canGoBack() ? () => <HeaderBackButton /> : undefined,
      })}
    >
      <Stack.Screen
        name="CategoryList"
        component={CategoryListScreen}
        options={{ headerTitle: () => <BrandTitle />, headerShown: !isDesktop }}
      />
      <Stack.Screen
        name="CategoryGroup"
        component={CategoryGroupScreen}
        options={({ route }) => ({
          title: CATEGORY_GROUPS.find((g) => g.id === route.params.groupId)?.name ?? 'Category',
        })}
      />
      <Stack.Screen
        name="CompanyList"
        component={CompanyListScreen}
        options={({ route }) => ({
          title: categories.find((c) => c.id === route.params.categoryId)?.name ?? 'Companies',
        })}
      />
      <Stack.Screen
        name="CompanyDetail"
        component={CompanyDetailScreen}
        options={({ route }) => ({
          title: businessListings.find((c) => c.id === route.params.companyId)?.name ?? 'Company',
        })}
      />
      <Stack.Screen name="RequestQuote" component={RequestQuoteScreen} options={{ title: 'Request a quote' }} />
      <Stack.Screen name="InstantBook" component={InstantBookScreen} options={{ title: 'Book a time' }} />
      <Stack.Screen
        name="ComingSoon"
        component={ComingSoonScreen}
        options={({ route }) => ({
          title: categories.find((c) => c.id === route.params.categoryId)?.name ?? 'Coming soon',
        })}
      />
    </Stack.Navigator>
  );
}
