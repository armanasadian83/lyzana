import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { WebProviders } from '../src/WebProviders';
import './globals.css';

export const metadata: Metadata = {
  title: 'لیزانا',
  description: 'آنالیز پوست و مو و مشاهدهٔ گزارش‌ها در لیزانا',
  applicationName: 'Lyzana',
  icons: { icon: '/lyzana-icon.png', apple: '/lyzana-icon.png' },
  appleWebApp: { capable: true, title: 'لیزانا', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#FFF8F6',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        <WebProviders>{children}</WebProviders>
        <noscript>برای استفاده از لیزانا، جاوااسکریپت را فعال کنید.</noscript>
      </body>
    </html>
  );
}
