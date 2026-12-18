import { useState } from 'react';
import { approximate } from '../lib/formatting';
import { totalAt } from '../lib/model';
import type { Country } from '../lib/types';
import { urlFor } from '../lib/url';

export function CopyLinkButton({ url, label = 'Copy link' }: { url: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState('copied');
    } catch {
      setState('failed');
    }
    setTimeout(() => setState('idle'), 4000);
  };
  return (
    <span className="copy">
      <button type="button" className="text-button" onClick={copy}>{label}</button>
      <span role="status">{state === 'copied' ? 'Link copied' : state === 'failed' ? `Copy this address: ${url}` : ''}</span>
    </span>
  );
}

export function ShareBar({ countries, selected }: { countries: Country[]; selected: string | null }) {
  const url = urlFor(selected);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const share = () => {
    const deficit = approximate(totalAt(countries, Date.now()).deficit);
    navigator
      .share({ title: 'Africa Power Clock', text: `An estimated ${deficit} people in Africa live without electricity.`, url })
      .catch(() => undefined); // The person closed the share sheet.
  };
  return (
    <div className="share">
      {canShare && <button type="button" className="text-button" onClick={share}>Share</button>}
      <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
        Share on LinkedIn
      </a>
      <CopyLinkButton url={url} />
    </div>
  );
}
