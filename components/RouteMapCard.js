'use client';

import { useState } from 'react';
import RouteMap from '@/components/RouteMap';
import { googleMapsUrl, formatDuration } from '@/lib/maps';
import { supabase } from '@/lib/supabase';
import { useT } from '@/lib/i18n/provider';

// Booking detail me: "Map me dekhein" button. Map tabhi load hota hai jab button dabaya jaye.
export default function RouteMapCard({ booking }) {
  const tx = useT();
  const [open, setOpen] = useState(false);

  // Purani booking me km save nahi hai to pehli baar map dekhne par save ho jata hai
  // (sirf booking post karne wale ka save hota hai, baaki ke liye chupchap ignore).
  function remember(r) {
    if (booking.route_km != null) return;
    supabase
      .rpc('save_route_info', { p_booking: booking.id, p_km: r.km, p_minutes: r.minutes != null ? Math.round(r.minutes) : null })
      .then(() => {}, () => {});
  }

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-800">{tx("Route aur km")}</h2>
          <p className="text-xs text-slate-500">{booking.from_city} → {booking.to_city}</p>
          {booking.route_km != null && (
            <p className="mt-0.5 text-xs font-semibold text-brand">
              ~{Math.round(Number(booking.route_km))} km
              {booking.route_minutes != null ? ` · ${formatDuration(Number(booking.route_minutes), tx)}` : ''}
            </p>
          )}
        </div>
        <button onClick={() => setOpen((v) => !v)} className="btn-dark" aria-expanded={open}>
          {open ? tx("Map band karein") : tx("Map me dekhein")}
        </button>
      </div>
      {open && (
        <RouteMap
          from={booking.from_city}
          to={booking.to_city}
          pickupAddress={booking.pickup_address}
          tripDays={booking.trip_days}
          fromCoord={{ lat: booking.from_lat, lon: booking.from_lon }}
          toCoord={{ lat: booking.to_lat, lon: booking.to_lon }}
          onResult={remember}
        />
      )}
      <a
        href={googleMapsUrl(booking.pickup_address ? `${booking.pickup_address}, ${booking.from_city}` : booking.from_city, booking.to_city)}
        target="_blank"
        rel="noopener noreferrer"
        className="block text-center text-sm font-semibold text-brand underline"
      >
        {tx("Google Maps me kholein")}</a>
    </div>
  );
}
