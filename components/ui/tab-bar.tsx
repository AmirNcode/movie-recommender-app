'use client';

import { CircleUserRound, Bookmark, Clapperboard, GalleryHorizontalEnd, Users, type LucideIcon } from 'lucide-react';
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
  const pathname = usePathname();
  const current = currentTab(pathname);

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 bg-bar lg:inset-y-0 lg:right-auto lg:w-52 lg:px-4 lg:pt-12"
    >
      <ul className="mx-auto grid h-(--tabs-height) max-w-lg grid-cols-4 lg:flex lg:h-auto lg:flex-col lg:gap-2">
        {TABS.map(({ href, label }) => {
          const Icon = ICONS[href];
          const isCurrent = href === current;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={isCurrent ? 'page' : undefined}
                className={cn(
                  'relative isolate flex h-full flex-col items-center gap-1 pt-4 lg:h-14 lg:flex-row lg:gap-4 lg:rounded-button lg:px-5 lg:pt-0 lg:text-lg text-sm font-semibold -outline-offset-4',
                  isCurrent ? 'text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {/* The red carpet leads to where you are. */}
                {isCurrent && (
                  <span
                    aria-hidden
                    className="absolute inset-0 -z-10 origin-bottom bg-red lg:rounded-button lg:[clip-path:none] [clip-path:polygon(24%_0,76%_0,100%_100%,0_100%)] motion-safe:animate-carpet"
                  />
                )}
                <Icon aria-hidden size={24} strokeWidth={2} />
                {label}
              </Link>
            </li>
          );
        })}
        <li className="hidden lg:block">
          <Link
            href="/profile"
            aria-current={pathname === '/profile' ? 'page' : undefined}
            className="flex h-14 items-center gap-4 rounded-button px-5 text-lg font-semibold text-muted aria-[current=page]:bg-red aria-[current=page]:text-ink"
          >
            <CircleUserRound aria-hidden />
            Profile
          </Link>
        </li>
      </ul>
    </nav>
  );
}
