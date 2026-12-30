import type { MetadataRoute } from 'next';
import { SLOGAN } from '@/lib/brand';
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Filmmoo',
    short_name: 'Filmmoo',
    description: SLOGAN,
    start_url: '/swipe',
    display: 'standalone',
    background_color: '#0f0a0a',
    theme_color: '#0f0a0a',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
