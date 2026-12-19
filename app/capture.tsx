import { Redirect, Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { useAuth } from '../src/auth-context';
import { Shell } from '../src/components/Shell';
import type { AnalysisKind, Report } from '../src/data';
import { useReports } from '../src/reports-context';
import { CaptureScreen } from '../src/screens/Capture';

export default function Capture() {
  const router = useRouter();
  const { account } = useAuth();
  const { addReport, freeAnalysisUsed } = useReports();
  const completing = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const complete = useCallback(async (kind: AnalysisKind, photos: NonNullable<Report['photos']>) => {
    if (completing.current) return;
    completing.current = true;
    try {
      const report = await addReport(kind, photos);
      if (!mounted.current) return;
      if (report) router.replace({ pathname: '/report/[id]', params: { id: report.id } });
      else router.replace('/subscription');
    } finally { completing.current = false; }
  }, [router, addReport]);

  if (freeAnalysisUsed && !completing.current) return <Redirect href="/subscription" />;

  return (
    <Shell wizard>
      <Stack.Screen options={{ title: 'ثبت عکس | لیزانا', gestureEnabled: false }} />
      <CaptureScreen
        verified={account !== null}
        onComplete={complete}
        onExit={() => router.canGoBack() ? router.back() : router.replace('/')}
      />
    </Shell>
  );
}

