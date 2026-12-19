import { useFonts, Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_700Bold } from '@expo-google-fonts/vazirmatn';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/auth-context';
import { ReportsProvider, useReports } from '../src/reports-context';
import { colors } from '../src/theme';

function AppNavigator() {
  const [loaded, fontError] = useFonts({ Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_700Bold });
  const { ready: reportsReady } = useReports();
  const { ready: authReady } = useAuth();
  const started = useRef(false);
  const pending = (!loaded && !fontError) || !reportsReady || !authReady;

  useEffect(() => {
    if (!pending) started.current = true;
  }, [pending]);

  if (pending && !started.current) {
    return <View style={styles.loading}><ActivityIndicator color={colors.accent} accessibilityLabel="در حال بارگذاری" /></View>;
  }

  // Preserve the active route when login starts loading this account's reports.
  // Removing Stack here resets the capture walkthrough to the home screen.
  return (
    <View style={styles.container}>
      <View
        style={styles.container}
        pointerEvents={pending ? 'none' : 'auto'}
        accessibilityElementsHidden={pending}
        importantForAccessibility={pending ? 'no-hide-descendants' : 'auto'}
        aria-hidden={pending}
      >
        <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: colors.background } }} />
      </View>
      {pending && <View style={[styles.loading, StyleSheet.absoluteFill]}><ActivityIndicator color={colors.accent} accessibilityLabel="در حال بارگذاری" /></View>}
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
  loading: { flex: 1, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' },
});

