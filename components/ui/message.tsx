import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type MessageAction = { label: string } & ({ href: string } | { onClick: () => void });

/** Takes the place of a screen's content: what is going on, and what to do next. */
export function Message({
  title,
  actions,
  children,
}: {
  title: string;
  /** The first one is the main one. */
  actions: MessageAction[];
  children?: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-4 text-center">
      <h2 className="font-title text-4xl text-balance">{title}</h2>
      {children && <p className="mt-2 max-w-prose text-muted">{children}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {actions.map((action, index) => {
          const className = cn(
            'flex min-h-13 items-center rounded-button px-6 font-semibold',
            index === 0 ? 'bg-ink text-ground' : 'bg-raised'
          );
          return 'href' in action ? (
            <Link key={action.label} href={action.href} className={className}>
              {action.label}
            </Link>
          ) : (
            <button key={action.label} type="button" onClick={action.onClick} className={className}>
              {action.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
