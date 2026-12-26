import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, I18nManager, StyleSheet, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { IBMPlexSansArabic_400Regular } from '@expo-google-fonts/ibm-plex-sans-arabic/400Regular';
import { IBMPlexSansArabic_500Medium } from '@expo-google-fonts/ibm-plex-sans-arabic/500Medium';
import { IBMPlexSansArabic_600SemiBold } from '@expo-google-fonts/ibm-plex-sans-arabic/600SemiBold';
import { IBMPlexSansArabic_700Bold } from '@expo-google-fonts/ibm-plex-sans-arabic/700Bold';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppText } from '../components/AppText';
import { colors } from '../constants/theme';
import { getDatabase } from '../database/client';
import { AppProvider, useAppContext } from '../hooks/AppContext';
import {
  configureNotificationHandler,
  syncDailyReminderSchedule,
} from '../services/notificationService';

// Enforce full Arabic RTL across the entire application
I18nManager.allowRTL(true);
I18nManager.forceRTL(true);

configureNotificationHandler();
SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const router = useRouter();
  const { theme, palette, loadThemeFromDb } = useAppContext();
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const [fontsLoaded, fontError] = useFonts({
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
  });

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await getDatabase();
        await loadThemeFromDb();
        if (mounted) {
          setDbReady(true);
          syncDailyReminderSchedule().catch(() => {});
        }
      } catch (err) {
        if (mounted) {
          setDbError(err instanceof Error ? err.message : 'Database init failed');
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadThemeFromDb]);

  // Re-sync recurring daily reminder when returning to foreground (handles app updates/timezone changes)
  useEffect(() => {
    if (!dbReady) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncDailyReminderSchedule().catch(() => {});
      }
    });
    return () => sub.remove();
  }, [dbReady]);

  // Navigate to relevant screen when user taps a local reminder notification
  useEffect(() => {
    if (!dbReady) return;
    const navigateFromResponse = (response: Notifications.NotificationResponse | null) => {
      const target = response?.notification.request.content.data?.screen;
      if (
        target === '/(tabs)' ||
        target === '/(tabs)/hifd' ||
        target === '/(tabs)/moraja3a' ||
        target === '/(tabs)/wird'
      ) {
        router.push(target);
      }
    };

    Notifications.getLastNotificationResponseAsync()
      .then((res) => {
        if (res) navigateFromResponse(res);
      })
      .catch(() => {});

    const sub = Notifications.addNotificationResponseReceivedListener(navigateFromResponse);
    return () => sub.remove();
  }, [dbReady, router]);

  useEffect(() => {
    if ((fontsLoaded || fontError) && (dbReady || dbError)) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError, dbReady, dbError]);

  if (dbError) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <AppText size={16} weight="semiBold" tone="danger" align="center">
          تعذّر تهيئة قاعدة البيانات المحلية
        </AppText>
        <AppText size={13} tone="secondary" align="center" style={{ marginTop: 8 }}>
          {dbError}
        </AppText>
      </View>
    );
  }

  if (!fontsLoaded && !fontError) {
    return <View style={[styles.center, { backgroundColor: colors.background }]} />;
  }

  if (!dbReady) {
    return (
      <View style={[styles.center, { backgroundColor: palette.background }]}>
        <ActivityIndicator color={palette.accent} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.background },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="settings"
          options={{
            animation: 'slide_from_left',
          }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
});
