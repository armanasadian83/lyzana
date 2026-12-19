import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../src/auth-context';
import { Shell } from '../src/components/Shell';
import { PhoneVerification } from '../src/screens/PhoneVerification';

export default function SignIn() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { account } = useAuth();
  const destination = from === 'profile' ? '/profile' : '/';

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace(destination);
  }

  if (account) return <Redirect href={destination} />;

  return (
    <Shell wizard>
      <Stack.Screen options={{ title: 'ورود و ثبت‌نام | لیزانا', gestureEnabled: false }} />
      <PhoneVerification
        heading="ورود / ثبت‌نام"
        description="برای ورود یا ساخت حساب، شماره موبایل خود را وارد کنید."
        onExit={close}
        onVerified={close}
      />
    </Shell>
  );
}
