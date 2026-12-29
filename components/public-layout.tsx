import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/site-footer';

/** The frame around pages that need no account. */
export function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <SiteFooter />
    </>
  );
}
