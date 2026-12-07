'use client';

import { useEffect, useState } from 'react';
import { formatDuration } from '@/lib/maps';
import { getOlaRoute, validCoord } from '@/lib/olaRoute';
import { useT } from '@/lib/i18n/provider';

// Map Google Maps ka apna panel hai (iframe, bina key ke). Km aur samay Ola Maps se.
// Jagah ka coordinate ho (booking post karte waqt chuni hui jagah) to wahi use hota hai, warna naam se.
function embedUrl(from, to, pickupAddress, fromCoord, toCoord) {
  const a = validCoord(fromCoord)
    ? `${Number(fromCoord.lat)},${Number(fromCoord.lon)}`
    : pickupAddress
    ? `${pickupAddress}, ${from}, India`
    : `${from}, India`;
  const b = validCoord(toCoord) ? `${Number(toCoord.lat)},${Number(toCoord.lon)}` : `${to}, India`;
  return `https://maps.google.com/maps?saddr=${encodeURIComponent(a)}&daddr=${encodeURIComponent(b)}&dirflg=d&output=embed&hl=en`;
}

export default function RouteMap({ from, to, pickupAddress, tripDays, fromCoord, toCoord, onResult }) {
  const tx = useT();
  const [state, setState] = useState({ status: 'loading' });
  const fLat = fromCoord ? fromCoord.lat : null;
  const fLon = fromCoord ? fromCoord.lon : null;
  const tLat = toCoord ? toCoord.lat : null;
  const tLon = toCoord ? toCoord.lon : null;

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    (async () => {
      const r = await getOlaRoute({ from, to, pickupAddress, fromCoord: { lat: fLat, lon: fLon }, toCoord: { lat: tLat, lon: tLon } });
      if (cancelled) return;
      if (r && !r.error) {
        setState({ status: 'ok', km: r.km, minutes: r.minutes });
        if (onResult) onResult(r);
      } else {
        setState({ status: 'error', message: (r && r.error) || '' });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, pickupAddress, fLat, fLon, tLat, tLon]);

  return (
    <div className="space-y-2">
      {state.status === 'ok' && (
        <div className="grid grid-cols-2 gap-2">
          <div className="stat">
            <p className="text-lg font-bold text-brand">{Math.round(state.km)} km</p>
            <p className="text-[11px] text-slate-500">{tx("{0} to {1} (road)", [from, to])}</p>
          </div>
          {state.minutes != null && (
            <div className="stat">
              <p className="text-lg font-bold text-brand">{formatDuration(state.minutes, tx)}</p>
              <p className="text-[11px] text-slate-500">{tx("Approx. time")}</p>
            </div>
          )}
        </div>
      )}
      {state.status === 'loading' && <p className="text-xs text-slate-500">{tx("Finding km and time...")}</p>}
      {state.status === 'error' && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
          {tx("Could not get km and time right now.")} {state.message}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl bg-slate-100">
        <iframe
          title={tx("{0} to {1} (road)", [from, to])}
          src={embedUrl(from, to, pickupAddress, fromCoord, toCoord)}
          className="h-80 w-full border-0"
          loading="lazy"
          allowFullScreen
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>

      <p className="text-xs text-slate-500">
        {state.status === 'ok'
          ? tx("Km and time above are from Ola Maps, one way. Google's panel inside the map shows its own km and time, which may differ slightly.")
          : tx("The map is from Google. Use the Google Maps link below for the full map.")}
        {tripDays > 1 ? ` ${tx("For a multi-day trip the total km will be more than this.")}` : ''}
      </p>
    </div>
  );
}
