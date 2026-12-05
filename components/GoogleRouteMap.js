'use client';

import { useEffect, useRef, useState } from 'react';
import { formatDuration, geocode, getRoute } from '@/lib/maps';
import { distanceKm } from '@/lib/location';

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
let loader = null;

// Google Maps script ek hi baar load hoti hai
function loadGoogle() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.google && window.google.maps && window.google.maps.importLibrary) return Promise.resolve();
  if (loader) return loader;
  loader = new Promise((resolve, reject) => {
    window.__tcGmapsReady = () => resolve();
    window.gm_authFailure = () => {
      if (typeof window.__tcGmapsAuthFail === 'function') window.__tcGmapsAuthFail();
      reject(new Error('Google Maps key sahi nahi hai ya billing band hai.'));
    };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(KEY)}&v=weekly&loading=async&callback=__tcGmapsReady`;
    s.async = true;
    s.onerror = () => reject(new Error('Google ki script load nahi hui.'));
    document.head.appendChild(s);
  });
  loader.catch(() => {
    loader = null;
  });
  return loader;
}

function pathKm(path) {
  let km = 0;
  for (let i = 1; i < path.length; i += 1) {
    km += distanceKm({ lat: path[i - 1].lat, lon: path[i - 1].lng }, { lat: path[i].lat, lon: path[i].lng });
  }
  return km;
}

// Pehle Google Routes se route. Wo na chale (jaise Routes API enable na ho) to free OSRM ka route Google map par.
async function getPath(Route, from, to, pickupAddress) {
  const request = {
    origin: pickupAddress ? `${pickupAddress}, ${from}, India` : `${from}, India`,
    destination: `${to}, India`,
    travelMode: 'DRIVING',
  };
  try {
    let routes;
    try {
      ({ routes } = await Route.computeRoutes({ ...request, fields: ['path', 'distanceMeters', 'durationMillis'] }));
    } catch {
      ({ routes } = await Route.computeRoutes({ ...request, fields: ['path'] }));
    }
    const r = routes && routes[0];
    if (!r || !r.path || r.path.length < 2) throw new Error('Route nahi mila.');
    const path = r.path.map((p) => (typeof p.lat === 'function' ? { lat: p.lat(), lng: p.lng() } : { lat: p.lat, lng: p.lng }));
    return {
      path,
      km: typeof r.distanceMeters === 'number' ? r.distanceMeters / 1000 : pathKm(path),
      minutes: typeof r.durationMillis === 'number' ? r.durationMillis / 60000 : null,
    };
  } catch (e) {
    // Sirf developer ke liye console me, user ko kuch nahi dikhta
    console.warn('[map] Google Routes nahi chala, free route use ho raha hai:', e && e.message ? e.message : e);
    const a = (pickupAddress && (await geocode(`${pickupAddress}, ${from}`))) || (await geocode(`${from}, India`));
    const b = await geocode(`${to}, India`);
    if (!a || !b) throw new Error('Location nahi mili.');
    const r = await getRoute(a, b);
    return { path: r.coords.map(([lat, lng]) => ({ lat, lng })), km: r.km, minutes: r.minutes };
  }
}

// Google map dikhata hai. Google script hi na chale to onFail se free Leaflet map par chala jata hai.
export default function GoogleRouteMap({ from, to, pickupAddress, tripDays, onFail }) {
  const box = useRef(null);
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    let polyline = null;
    const markers = [];
    window.__tcGmapsAuthFail = () => {
      if (cancelled) return;
      setState({ status: 'error' });
      if (onFail) onFail('Google key/billing/restriction ki dikkat');
    };

    (async () => {
      try {
        await loadGoogle();
        const [{ Map }, { Route }] = await Promise.all([
          window.google.maps.importLibrary('maps'),
          window.google.maps.importLibrary('routes'),
        ]);
        if (cancelled || !box.current) return;

        const { path, km, minutes } = await getPath(Route, from, to, pickupAddress);
        if (cancelled) return;

        const map = new Map(box.current, { mapTypeControl: false, streetViewControl: false, fullscreenControl: false });
        polyline = new window.google.maps.Polyline({ path, strokeColor: '#0B3A8F', strokeWeight: 5, strokeOpacity: 0.9, map });
        markers.push(new window.google.maps.Marker({ position: path[0], map, label: 'A' }));
        markers.push(new window.google.maps.Marker({ position: path[path.length - 1], map, label: 'B' }));
        const bounds = new window.google.maps.LatLngBounds();
        path.forEach((p) => bounds.extend(p));
        map.fitBounds(bounds, 28);
        setState({ status: 'ok', km, minutes });
      } catch (e) {
        if (!cancelled) {
          setState({ status: 'error' });
          if (onFail) onFail(e && e.message ? e.message : 'Google Map nahi chala');
        }
      }
    })();

    return () => {
      cancelled = true;
      window.__tcGmapsAuthFail = null;
      if (polyline) polyline.setMap(null);
      markers.forEach((m) => m.setMap(null));
    };
  }, [from, to, pickupAddress, onFail]);

  return (
    <div className="space-y-2">
      {state.status === 'ok' && (
        <div className="grid grid-cols-2 gap-2">
          <div className="stat">
            <p className="text-lg font-bold text-brand">{Math.round(state.km)} km</p>
            <p className="text-[11px] text-slate-500">{from} se {to} tak (road)</p>
          </div>
          <div className="stat">
            <p className="text-lg font-bold text-brand">{state.minutes ? formatDuration(state.minutes) : '-'}</p>
            <p className="text-[11px] text-slate-500">Lagbhag samay</p>
          </div>
        </div>
      )}
      <div className="relative overflow-hidden rounded-2xl bg-slate-100">
        <div ref={box} className="h-64 w-full" aria-label={`${from} se ${to} ka route map`} />
        {state.status === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100/90 text-sm text-slate-600">
            Map aur route load ho raha hai...
          </div>
        )}
      </div>
      {state.status === 'ok' && (
        <p className="text-xs text-slate-500">
          Yeh ek taraf ka road route hai, andaza hai{tripDays > 1 ? '. Multi-day trip me total km isse zyada hoga' : ''}.
        </p>
      )}
    </div>
  );
}
