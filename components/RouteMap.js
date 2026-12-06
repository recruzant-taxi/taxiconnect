'use client';

import { useEffect, useState } from 'react';
import { formatDuration } from '@/lib/maps';
import { getOlaRoute } from '@/lib/olaRoute';

// Map Google Maps ka apna panel (iframe) hai, bina key ke. Km aur samay upar Ola Maps se dikhte hain.
function embedUrl(from, to, pickupAddress) {
  const a = pickupAddress ? `${pickupAddress}, ${from}, India` : `${from}, India`;
  const b = `${to}, India`;
  return `https://maps.google.com/maps?saddr=${encodeURIComponent(a)}&daddr=${encodeURIComponent(b)}&dirflg=d&output=embed&hl=en`;
}

export default function RouteMap({ from, to, pickupAddress, tripDays, onResult }) {
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    (async () => {
      const r = await getOlaRoute({ from, to, pickupAddress });
      if (cancelled) return;
      if (r && !r.error) {
        setState({ status: 'ok', km: r.km, minutes: r.minutes });
        if (onResult) onResult(r);
      } else {
        setState({ status: 'error', message: (r && r.error) || 'Km nahi mil paaya.' });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, pickupAddress]);

  return (
    <div className="space-y-2">
      {state.status === 'ok' && (
        <div className="grid grid-cols-2 gap-2">
          <div className="stat">
            <p className="text-lg font-bold text-brand">{Math.round(state.km)} km</p>
            <p className="text-[11px] text-slate-500">{from} se {to} tak (road)</p>
          </div>
          {state.minutes != null && (
            <div className="stat">
              <p className="text-lg font-bold text-brand">{formatDuration(state.minutes)}</p>
              <p className="text-[11px] text-slate-500">Lagbhag samay</p>
            </div>
          )}
        </div>
      )}
      {state.status === 'loading' && <p className="text-xs text-slate-500">Km aur samay nikal rahe hain...</p>}
      {state.status === 'error' && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Km nahi mila. Wajah: {state.message}</p>
      )}

      <div className="overflow-hidden rounded-2xl bg-slate-100">
        <iframe
          title={`${from} se ${to} ka route map`}
          src={embedUrl(from, to, pickupAddress)}
          className="h-80 w-full border-0"
          loading="lazy"
          allowFullScreen
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>

      <p className="text-xs text-slate-500">
        {state.status === 'ok'
          ? 'Upar ka km aur samay Ola Maps ke hisaab se, ek taraf ka. Map ke andar Google apna km/samay alag se dikhata hai, jo thoda alag ho sakta hai.'
          : 'Map Google ka hai. Neeche "Google Maps me kholein" se poora map khul jata hai.'}
        {tripDays > 1 ? ' Multi-day trip me total km isse zyada hoga.' : ''}
      </p>
    </div>
  );
}
