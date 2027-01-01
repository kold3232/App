import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import React from 'react';
import DashboardScreen from '../screens/company/DashboardScreen';
import EarningsScreen from '../screens/company/EarningsScreen';
import CalendarScreen from '../screens/company/CalendarScreen';
import MyListingScreen from '../screens/company/MyListingScreen';
import AccountScreen from '../screens/AccountScreen';
import { colors } from '../theme';
import { TabIcon } from './TabIcon';
import { DesktopSidebar } from './DesktopSidebar';
import { useDesktopGutter, useSidebarWidth, useIsDesktop } from '../lib/layout';
import { useWindowDimensions } from 'react-native';
import { CompanyTabParamList } from './types';
import { useApp } from '../context/AppContext';

const Tab = createBottomTabNavigator<CompanyTabParamList>();

const ICONS: Record<keyof CompanyTabParamList, { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap }> = {
  Dashboard: { active: 'file-tray-full', inactive: 'file-tray-full-outline' },
  Calendar: { active: 'calendar', inactive: 'calendar-outline' },
  Earnings: { active: 'cash', inactive: 'cash-outline' },
  MyListing: { active: 'pricetag', inactive: 'pricetag-outline' },
  Settings: { active: 'person', inactive: 'person-outline' },
};

export default function CompanyNavigator() {
  // On a computer the bottom tabs become a left-hand menu and each page is
  // centred in a readable column. Phones are unchanged.
  const isDesktop = useIsDesktop();
  const { width } = useWindowDimensions();
  const gutter = useDesktopGutter(width - useSidebarWidth());
  const { unreadMessages } = useApp();
  return (
    <Tab.Navigator
      tabBar={isDesktop ? (props) => <DesktopSidebar {...props} /> : undefined}
      screenOptions={({ route }) => ({
        tabBarPosition: isDesktop ? 'left' : 'bottom',
        sceneStyle: isDesktop ? { paddingHorizontal: gutter, backgroundColor: colors.surfaceAlt } : undefined,
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, borderTopWidth: 1.5 },
        // flexShrink 0: browsers otherwise squash the label to half its height.
        tabBarLabelStyle: { fontSize: 11.5, fontWeight: '600', flexShrink: 0 },
        tabBarIcon: ({ focused, color }) => {
          const icons = ICONS[route.name as keyof CompanyTabParamList];
          return <TabIcon name={focused ? icons.active : icons.inactive} focused={focused} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="Dashboard"
        component={DashboardScreen}
        options={{ title: 'Requests', tabBarBadge: unreadMessages > 0 ? unreadMessages : undefined }}
      />
      <Tab.Screen name="Calendar" component={CalendarScreen} options={{ title: 'Calendar' }} />
      <Tab.Screen name="Earnings" component={EarningsScreen} options={{ title: 'Earnings' }} />
      <Tab.Screen name="MyListing" component={MyListingScreen} options={{ title: 'My Listing' }} />
      <Tab.Screen name="Settings" options={{ title: 'Account' }}>{() => <AccountScreen />}</Tab.Screen>
    </Tab.Navigator>
  );
}
