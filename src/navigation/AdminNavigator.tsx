import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import React from 'react';
import AdminCasesScreen from '../screens/admin/AdminCasesScreen';
import AdminCategoriesScreen from '../screens/admin/AdminCategoriesScreen';
import AdminInsightsScreen from '../screens/admin/AdminInsightsScreen';
import AdminQueueScreen from '../screens/admin/AdminQueueScreen';
import { colors } from '../theme';
import AdminBusinessesNavigator from './AdminBusinessesNavigator';
import { TabIcon } from './TabIcon';
import { DesktopSidebar } from './DesktopSidebar';
import { useDesktopGutter, useSidebarWidth, useIsDesktop } from '../lib/layout';
import { useWindowDimensions } from 'react-native';
import { AdminTabParamList } from './types';

const Tab = createBottomTabNavigator<AdminTabParamList>();

const ICONS: Record<keyof AdminTabParamList, { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap }> = {
  Queue: { active: 'checkmark-done', inactive: 'checkmark-done-outline' },
  Businesses: { active: 'business', inactive: 'business-outline' },
  Cases: { active: 'chatbubbles', inactive: 'chatbubbles-outline' },
  Categories: { active: 'grid', inactive: 'grid-outline' },
  Insights: { active: 'bar-chart', inactive: 'bar-chart-outline' },
};

export default function AdminNavigator() {
  // On a computer the bottom tabs become a left-hand menu and each page is
  // centred in a readable column. Phones are unchanged.
  const isDesktop = useIsDesktop();
  const { width } = useWindowDimensions();
  const gutter = useDesktopGutter(width - useSidebarWidth());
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
          const icons = ICONS[route.name as keyof AdminTabParamList];
          return <TabIcon name={focused ? icons.active : icons.inactive} focused={focused} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Queue" component={AdminQueueScreen} options={{ title: 'Needs attention', tabBarLabel: 'To do' }} />
      <Tab.Screen name="Businesses" component={AdminBusinessesNavigator} options={{ title: 'Businesses' }} />
      <Tab.Screen name="Cases" component={AdminCasesScreen} options={{ title: 'Cases' }} />
      <Tab.Screen name="Categories" component={AdminCategoriesScreen} options={{ title: 'Categories' }} />
      <Tab.Screen name="Insights" component={AdminInsightsScreen} options={{ title: 'Insights' }} />
    </Tab.Navigator>
  );
}
