'use client';

import { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import { geocode, getRoute, formatDuration } from '@/lib/maps';
import { getOlaRoute } from '@/lib/olaRoute';

const pin = (L, label, color) =>
  L.divIcon({
    className: '',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<div style="width:30px;height:30px;border-radius:9999px;background:${color};color:#fff;font:700 14px system-ui;display:flex;align-items:center;justify-content:center;border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.35)">${label}</div>`,
  });

export default function RouteMap({ from, to, pickupAddress, tripDays }) {
  const box = useRef(null);
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    let map = null;
    setState({ status: 'loading' });

    (async () => {
      try {
        // Km aur samay Ola Maps se; na mile to purana OpenStreetMap tarika
        const gr = await getOlaRoute({ from, to, pickupAddress });
        const g = gr && !gr.error ? gr : null;
        const olaError = gr && gr.error ? gr.error : '';
        if (cancelled) return;

        let start = g ? g.start : null;
        let end = g ? g.end : null;
        if (!g) {
          start =
            (pickupAddress && (await geocode(`${pickupAddress}, ${from}`))) || (await geocode(`${from}, India`));
          end = await geocode(`${to}, India`);
        }
        if (cancelled) return;
        if (!start || !end) {
          setState({ status: 'notfound' });
          return;
        }

        // Map par line OSRM se (sirf dikhane ke liye). Wo na chale aur Ola ka km mil gaya ho to seedhi line.
        let route = null;
        try {
          route = await getRoute(start, end);
        } catch (e) {
          if (!g) throw e;
        }
        if (cancelled) return;
        const coords = route ? route.coords : [[start.lat, start.lon], [end.lat, end.lon]];
        const km = g ? g.km : route.km;
        const minutes = g && g.minutes != null ? g.minutes : route ? route.minutes : null;

        const L = (await import('leaflet')).default;
        if (cancelled || !box.current) return;

        map = L.map(box.current, { scrollWheelZoom: false });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 18,
          attribution: '© OpenStreetMap contributors',
        }).addTo(map);
        const line = L.polyline(coords, { color: '#0B3A8F', weight: 5, opacity: 0.9 }).addTo(map);
        L.marker([start.lat, start.lon], { icon: pin(L, 'A', '#0B3A8F') }).addTo(map);
        L.marker([end.lat, end.lon], { icon: pin(L, 'B', '#E0A800') }).addTo(map);
        map.fitBounds(line.getBounds(), { padding: [28, 28] });
        setState({ status: 'ok', km, minutes, ola: Boolean(g), olaError });
      } catch (e) {
        if (!cancelled) setState({ status: 'error', message: e.message });
      }
    })();

    return () => {
      cancelled = true;
      if (map) map.remove();
    };
  }, [from, to, pickupAddress]);

  return (
    <div className="space-y-2">
      {state.status === 'ok' && (
        <div className="grid grid-cols-2 gap-2">
          <div className="stat">
            <p className="text-lg font-bold text-brand">{Math.round(state.km)} km</p>
            <p className="text-[11px] text-slate-500">{from} se {to} tak ({state.ola ? 'Ola road' : 'road, andaza'})</p>
          </div>
          {state.minutes != null && (
            <div className="stat">
              <p className="text-lg font-bold text-brand">{formatDuration(state.minutes)}</p>
              <p className="text-[11px] text-slate-500">Lagbhag samay</p>
            </div>
          )}
        </div>
      )}

      <div className="relative overflow-hidden rounded-2xl bg-slate-100">
        <div ref={box} className="h-64 w-full" aria-label={`${from} se ${to} ka route map`} />
        {state.status !== 'ok' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100/90 px-4 text-center text-sm text-slate-600">
            {state.status === 'loading' && 'Map aur route load ho raha hai...'}
            {state.status === 'notfound' && 'In shehron ki location nahi mili. Neeche Google Maps se dekhein.'}
            {state.status === 'error' && state.message}
          </div>
        )}
      </div>

      {state.status === 'ok' && (
        <p className="text-xs text-slate-500">
          {state.ola
            ? 'Km aur samay Ola Maps ke hisaab se, ek taraf ka. Map par line sirf dikhane ke liye hai.'
            : 'Yeh ek taraf ka sabse chhota road route hai, andaza hai. Asli km chalne ke raaste par alag ho sakta hai.'}
          {tripDays > 1 ? ' Multi-day trip me total km isse zyada hoga.' : ''}
          {!state.ola && state.olaError && (
            <span className="mt-1 block rounded-lg bg-amber-50 p-2 text-amber-800">
              Ola km nahi mila, isliye andaza dikh raha hai. Wajah: {state.olaError}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
