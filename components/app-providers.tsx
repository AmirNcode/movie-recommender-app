'use client';

import { LibraryProvider } from './library/library';
import { MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';
import { DeckProvider } from '@/components/deck-provider';
import { OutboxNotice, OutboxProvider } from '@/components/outbox-provider';
import { PicksProvider } from '@/components/picks-provider';
import { ToastProvider } from '@/components/ui/toast';

/** What every signed-in screen shares. */
export function AppProviders({ userId, children }: { userId: string; children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <OutboxProvider userId={userId}>
        <ToastProvider notice={<OutboxNotice />}>
          {/* A new deck and new picks when someone else signs in. */}
          <DeckProvider key={userId}>
            <PicksProvider>
              <LibraryProvider>{children}</LibraryProvider>
            </PicksProvider>
          </DeckProvider>
        </ToastProvider>
      </OutboxProvider>
    </MotionConfig>
  );
}
