import type { ReactNode } from 'react';
import Link from 'next/link';
import { Film } from 'lucide-react';
import { SLOGAN } from '@/lib/brand';

interface AuthCardProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

/** Page frame shared by the password reset screens; matches login and signup. */
export function AuthCard({ title, subtitle, children }: AuthCardProps) {
  return (
    <div className="min-h-screen bg-ground flex flex-col items-center justify-center p-4 text-ink font-sans relative overflow-hidden">
      <div className="w-full max-w-sm z-10">
        <div className="text-center mb-8">
          <Link href="/" className="min-h-11 inline-flex items-center gap-2">
            <div className="w-10 h-10 rounded-xl bg-surface flex items-center justify-center shadow-lg">
              <Film className="text-ink" size={20} />
            </div>
            <span className="text-2xl font-bold tracking-tight">Filmmoo</span>
          </Link>
          <p className="mb-6 text-sm text-muted">{SLOGAN}</p>
          <h1 className="text-2xl font-semibold mb-2">{title}</h1>
          <p className="text-muted text-sm">{subtitle}</p>
        </div>

        <div className="bg-surface border border-muted/40 rounded-card p-6 backdrop-blur-xl shadow-2xl">{children}</div>
      </div>
    </div>
  );
}
