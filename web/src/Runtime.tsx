'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../../src/auth-context';
import { LaunchScreen } from '../../src/components/LaunchScreen';
import { ReportsProvider, useReports } from '../../src/reports-context';
import { NavigationProvider } from './expo-router';

function ReadyContent({ children }: { children: ReactNode }) {
  const { ready: authReady } = useAuth();
  const { ready: reportsReady } = useReports();
  const started = useRef(false);
  const pending = !authReady || !reportsReady;

  useEffect(() => {
    if (!pending) started.current = true;
  }, [pending]);

  if (pending && !started.current) return <LaunchScreen fontReady />;

  return (
    <View style={styles.container}>
      <View style={styles.container} pointerEvents={pending ? 'none' : 'auto'} aria-hidden={pending}>
        {children}
      </View>
      {pending && <View style={StyleSheet.absoluteFill}><LaunchScreen fontReady /></View>}
    </View>
  );
}

export default function Runtime({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider style={styles.container}>
      <AuthProvider>
        <ReportsProvider>
          <NavigationProvider>
            <ReadyContent>{children}</ReadyContent>
          </NavigationProvider>
        </ReportsProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, minHeight: 0 } });
