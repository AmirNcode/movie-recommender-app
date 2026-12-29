'use client';

import { useState } from 'react';
import { Copy, Link2, Share2 } from 'lucide-react';
import { secondary } from './setup';

export function Invite({ code }: { code: string }) {
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState('');
  const url = () => new URL('/join/' + code, location.origin).href;

  async function copy(link: boolean) {
    const value = link ? url() : code;
    try {
      await navigator.clipboard.writeText(value);
      setManual('');
      setNotice(link ? 'Invite link copied' : 'Code copied');
    } catch {
      setManual(value);
      setNotice('Select and copy your invite below.');
    }
  }
  async function share() {
    if (!navigator.share) return copy(true);
    try {
      await navigator.share({ title: 'Filmmoo Movie Night', text: 'Help pick tonight’s movie! Join with code ' + code, url: url() });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) await copy(true);
    }
  }
  return (
    <section className="rounded-card bg-surface p-4 text-center">
      <p className="text-sm text-muted">Invite code</p>
      <div className="my-2 flex items-center justify-center gap-3">
        <strong data-testid="night-code" className="select-all font-title text-5xl tracking-[0.12em]">{code}</strong>
        <button aria-label="Copy code" className={secondary} onClick={() => void copy(false)}><Copy size={20} /></button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button className={secondary} onClick={() => void copy(true)}><Link2 size={18} />Copy link</button>
        <button className={secondary} onClick={() => void share()}><Share2 size={18} />Share</button>
      </div>
      <p role="status" className="mt-3 text-sm text-muted">{notice || 'Invite friends before you start. Rooms last up to 24 hours.'}</p>
      {manual && <input aria-label="Invite to copy" className="mt-2 w-full rounded-button bg-ground p-3" readOnly value={manual} onFocus={(e) => e.target.select()} />}
    </section>
  );
}
