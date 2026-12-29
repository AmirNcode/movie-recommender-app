'use client';

import { Bookmark, Clapperboard, GalleryHorizontalEnd, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { TABS, currentTab, type TabPath } from '@/lib/routes';
import { cn } from '@/lib/utils';

const ICONS: Record<TabPath, LucideIcon> = {
  '/swipe': GalleryHorizontalEnd,
  '/for-you': Clapperboard,
  '/group': Users,
  '/library': Bookmark,
};

export function TabBar() {
  const current = currentTab(usePathname());

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 bg-bar">
      <ul className="mx-auto grid h-(--tabs-height) max-w-lg grid-cols-4">
        {TABS.map(({ href, label }) => {
          const Icon = ICONS[href];
          const isCurrent = href === current;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={isCurrent ? 'page' : undefined}
                className={cn(
                  'relative isolate flex h-full flex-col items-center gap-1 pt-4 text-sm font-semibold -outline-offset-4',
                  isCurrent ? 'text-ink' : 'text-muted hover:text-ink'
                )}
              >
                {/* The red carpet leads to where you are. */}
                {isCurrent && (
                  <span
                    aria-hidden
                    className="absolute inset-0 -z-10 origin-bottom bg-red [clip-path:polygon(24%_0,76%_0,100%_100%,0_100%)] motion-safe:animate-carpet"
                  />
                )}
                <Icon aria-hidden size={24} strokeWidth={2} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
