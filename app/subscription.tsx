import { Redirect, Stack, useRouter } from 'expo-router';
import { Shell } from '../src/components/Shell';
import { useReports } from '../src/reports-context';
import { SubscriptionScreen } from '../src/screens/Subscription';

export default function Subscription() {
  const router = useRouter();
  const { freeAnalysisUsed } = useReports();
  if (!freeAnalysisUsed) return <Redirect href="/" />;

  return (
    <Shell back={() => router.canGoBack() ? router.back() : router.replace('/')}>
      <Stack.Screen options={{ title: 'اشتراک لیزانا' }} />
      <SubscriptionScreen />
    </Shell>
  );
}
