import type { Metadata, Viewport } from 'next';
import { Sofia_Sans, Sofia_Sans_Extra_Condensed } from 'next/font/google';
import { SLOGAN } from '@/lib/brand';
import { getSiteUrl } from '@/lib/site-url';
import './globals.css';

const sofiaSans = Sofia_Sans({ subsets: ['latin', 'latin-ext'], variable: '--font-sofia-sans' });
const sofiaCondensed = Sofia_Sans_Extra_Condensed({
  subsets: ['latin', 'latin-ext'],
  weight: '800',
  variable: '--font-sofia-condensed',
});

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  title: 'Filmmoo',
  description: `${SLOGAN}. Swipe movies and get five picks a day.`,
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: '#0f0a0a',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sofiaSans.variable} ${sofiaCondensed.variable}`}>
      <body className="bg-ground font-sans text-ink antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
