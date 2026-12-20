'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';

const Runtime = dynamic(() => import('./Runtime'), {
  ssr: false,
  loading: () => (
    <div className="web-launch" role="status">
      <img src="/lyzana-icon.png" width="114" height="114" alt="" />
      <span>در حال آماده‌سازی</span>
    </div>
  ),
});

export function WebProviders({ children }: { children: ReactNode }) {
  return <Runtime>{children}</Runtime>;
}
