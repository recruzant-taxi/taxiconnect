'use client';

import { useEffect, useRef, useState } from 'react';
import { formatDuration } from '@/lib/maps';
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
    s.onerror = () => reject(new Error('Google ki script load nahi hui (internet ya key ka naam check karein).'));
    document.head.appendChild(s);
  });
  loader.catch(() => {
    loader = null;
  });
  return loader;
}

// Google Maps + Google Routes se route. Koi bhi dikkat aaye to onFail se Leaflet map par wapas chala jata hai.
export default function GoogleRouteMap({ from, to, pickupAddress, tripDays, onFail }) {
  const box = useRef(null);
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    let polyline = null;
    const markers = [];
    // Key galat ho ya billing band ho to Google khud yahi function bulata hai
    window.__tcGmapsAuthFail = () => {
      if (cancelled) return;
      setState({ status: 'error' });
      if (onFail) onFail('Key galat hai, billing band hai, ya website restriction me aapka domain nahi hai (Google Cloud > Credentials dekhein).');
    };

    (async () => {
      try {
        await loadGoogle();
        const [{ Map }, { Route }] = await Promise.all([
          window.google.maps.importLibrary('maps'),
          window.google.maps.importLibrary('routes'),
        ]);
        if (cancelled || !box.current) return;

        const origin = pickupAddress ? `${pickupAddress}, ${from}, India` : `${from}, India`;
        const request = { origin, destination: `${to}, India`, travelMode: 'DRIVING' };
        let routes;
        try {
          ({ routes } = await Route.computeRoutes({ ...request, fields: ['path', 'distanceMeters', 'durationMillis'] }));
        } catch (first) {
          // Koi extra field na chale to sirf path maang kar km khud nikaal lenge
          ({ routes } = await Route.computeRoutes({ ...request, fields: ['path'] }));
        }
        if (cancelled) return;
        if (!routes || !routes[0] || !routes[0].path || routes[0].path.length < 2) throw new Error('Route nahi mila.');

        const r = routes[0];
        const path = r.path.map((p) => (typeof p.lat === 'function' ? { lat: p.lat(), lng: p.lng() } : { lat: p.lat, lng: p.lng }));

        const map = new Map(box.current, { mapTypeControl: false, streetViewControl: false, fullscreenControl: false });
        polyline = new window.google.maps.Polyline({ path, strokeColor: '#0B3A8F', strokeWeight: 5, strokeOpacity: 0.9, map });
        markers.push(new window.google.maps.Marker({ position: path[0], map, label: 'A' }));
        markers.push(new window.google.maps.Marker({ position: path[path.length - 1], map, label: 'B' }));
        const bounds = new window.google.maps.LatLngBounds();
        path.forEach((p) => bounds.extend(p));
        map.fitBounds(bounds, 28);

        let km = typeof r.distanceMeters === 'number' ? r.distanceMeters / 1000 : null;
        if (km === null) {
          km = 0;
          for (let i = 1; i < path.length; i += 1) {
            km += distanceKm({ lat: path[i - 1].lat, lon: path[i - 1].lng }, { lat: path[i].lat, lon: path[i].lng });
          }
        }
        const minutes = typeof r.durationMillis === 'number' ? r.durationMillis / 60000 : null;
        setState({ status: 'ok', km, minutes });
      } catch (e) {
        if (!cancelled) {
          setState({ status: 'error' });
          const raw = String((e && e.message) || e || '').slice(0, 200);
          let why = raw;
          if (/routes api|PERMISSION_DENIED|has not been used|403|not enabled/i.test(raw)) {
            why = 'Google Cloud me Routes API enable nahi hai (ya key us API tak restricted nahi). ' + raw;
          } else if (/referer|referrer|RefererNotAllowed/i.test(raw)) {
            why = 'Key ki website restriction me aapka domain nahi hai. ' + raw;
          }
          if (onFail) onFail(why);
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
            Google Map aur route load ho raha hai...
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
