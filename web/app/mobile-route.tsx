'use client';

import dynamic from 'next/dynamic';

const screens = {
  home: dynamic(() => import('../../app/index'), { ssr: false }),
  capture: dynamic(() => import('../../app/capture'), { ssr: false }),
  compare: dynamic(() => import('../../app/compare'), { ssr: false }),
  history: dynamic(() => import('../../app/history'), { ssr: false }),
  profile: dynamic(() => import('../../app/profile'), { ssr: false }),
  report: dynamic(() => import('../../app/report/[id]'), { ssr: false }),
  settings: dynamic(() => import('../../app/settings'), { ssr: false }),
  signIn: dynamic(() => import('../../app/sign-in'), { ssr: false }),
  subscription: dynamic(() => import('../../app/subscription'), { ssr: false }),
};

export function MobileRoute({ screen }: { screen: keyof typeof screens }) {
  const Screen = screens[screen];
  return <Screen />;
}
