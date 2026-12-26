import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { BookMarked, BookOpen, Home, RotateCcw } from 'lucide-react-native';

type CustomTabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>
>[0];
import { AppText } from '../../components/AppText';
import { radii, spacing } from '../../constants/theme';
import { useAppContext } from '../../hooks/AppContext';

const TAB_CONFIG = [
  { name: 'index', label: 'الرئيسية', Icon: Home },
  { name: 'hifd', label: 'الحفظ', Icon: BookMarked },
  { name: 'moraja3a', label: 'المراجعة', Icon: RotateCcw },
  { name: 'wird', label: 'الورد', Icon: BookOpen },
] as const;

function FloatingPillTabBar({
  state,
  emitter,
  navigateToTab,
  insets,
}: CustomTabBarProps) {
  const { palette } = useAppContext();

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.barOuter,
        {
          bottom: Math.max(insets.bottom, 12),
        },
      ]}
    >
      <View
        style={[
          styles.pillContainer,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const cfg = TAB_CONFIG.find((c) => c.name === route.name);
          if (!cfg) return null;
          const isFocused = state.index === index;
          const IconComponent = cfg.Icon;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={cfg.label}
              style={[
                styles.tabItem,
                isFocused && {
                  backgroundColor: palette.accentMuted,
                },
              ]}
            >
              <IconComponent
                size={19}
                color={isFocused ? palette.accent : palette.textSecondary}
                strokeWidth={isFocused ? 2.2 : 1.8}
              />
              <AppText
                size={11}
                weight={isFocused ? 'semiBold' : 'medium'}
                tone={isFocused ? 'accent' : 'secondary'}
                align="center"
              >
                {cfg.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingPillTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'الرئيسية' }} />
      <Tabs.Screen name="hifd" options={{ title: 'الحفظ' }} />
      <Tabs.Screen name="moraja3a" options={{ title: 'المراجعة' }} />
      <Tabs.Screen name="wird" options={{ title: 'الورد' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  barOuter: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    alignItems: 'center',
  },
  pillContainer: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radii.pill,
    borderWidth: 1,
    padding: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },
  tabItem: {
    flex: 1,
    height: 52,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
});
