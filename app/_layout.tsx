import { Vazirmatn_400Regular } from '@expo-google-fonts/vazirmatn/400Regular';
import { Vazirmatn_500Medium } from '@expo-google-fonts/vazirmatn/500Medium';
import { Vazirmatn_700Bold } from '@expo-google-fonts/vazirmatn/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/auth-context';
import { LaunchScreen } from '../src/components/LaunchScreen';
import { ReportsProvider, useReports } from '../src/reports-context';
import { colors } from '../src/theme';

const hasNativeSplash = Platform.OS === 'ios' || Platform.OS === 'android';
if (hasNativeSplash) void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function AppNavigator() {
  const [loaded, fontError] = useFonts({ Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_700Bold });
  const { ready: reportsReady } = useReports();
  const { ready: authReady } = useAuth();
  const started = useRef(false);
  const nativeSplashReleased = useRef(false);
  const pending = (!loaded && !fontError) || !reportsReady || !authReady;

  useEffect(() => {
    if (!pending) started.current = true;
  }, [pending]);

  function releaseNativeSplash() {
    if (!hasNativeSplash || nativeSplashReleased.current) return;
    nativeSplashReleased.current = true;
    void SplashScreen.hideAsync().catch(() => undefined);
  }

  if (pending && !started.current) {
    return <LaunchScreen fontReady={loaded} onLayout={releaseNativeSplash} />;
  }

  // Preserve the active route when login starts loading this account's reports.
  // Removing Stack here resets the capture walkthrough to the home screen.
  return (
    <View style={styles.container} onLayout={releaseNativeSplash}>
      <View
        style={styles.container}
        pointerEvents={pending ? 'none' : 'auto'}
        accessibilityElementsHidden={pending}
        importantForAccessibility={pending ? 'no-hide-descendants' : 'auto'}
        aria-hidden={pending}
      >
        <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: colors.background } }} />
      </View>
      {pending && <View style={StyleSheet.absoluteFill}><LaunchScreen fontReady={loaded} /></View>}
    </View>
  );
}

export default function RootLayout() {
  useEffect(() => {
    if (Platform.OS === 'web') {
      document.documentElement.lang = 'fa';
      document.documentElement.dir = 'rtl';
    }
  }, []);
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ReportsProvider>
          <StatusBar style="dark" />
          <AppNavigator />
        </ReportsProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});

