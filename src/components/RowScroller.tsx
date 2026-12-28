import React from 'react';
import { ScrollView, StyleProp, View, ViewStyle } from 'react-native';
import { useIsDesktop } from '../lib/layout';

/**
 * A row of chips or cards. On a phone it is a sideways swipe, as before. On a
 * computer a mouse cannot swipe sideways, so the row wraps onto more lines
 * instead and everything is visible at once.
 */
export function RowScroller({
  children,
  contentContainerStyle,
  desktopStyle,
}: {
  children: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  desktopStyle?: StyleProp<ViewStyle>;
}) {
  const isDesktop = useIsDesktop();
  if (isDesktop) {
    return (
      <View style={[contentContainerStyle, { flexDirection: 'row', flexWrap: 'wrap', paddingRight: 0 }, desktopStyle]}>
        {children}
      </View>
    );
  }
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={contentContainerStyle}>
      {children}
    </ScrollView>
  );
}
