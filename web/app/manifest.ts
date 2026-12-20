import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'لیزانا',
    short_name: 'لیزانا',
    lang: 'fa',
    dir: 'rtl',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: '#FFF8F6',
    background_color: '#FFF4F3',
    icons: [{ src: '/lyzana-icon.png', sizes: '1024x1024', type: 'image/png' }],
  };
}
