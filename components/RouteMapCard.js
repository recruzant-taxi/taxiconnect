'use client';

import { useState } from 'react';
import RouteMap from '@/components/RouteMap';
import { googleMapsUrl } from '@/lib/maps';
import { useT } from '@/lib/i18n/provider';

// Booking detail me: "Map me route dekhein" button. Map tabhi load hota hai jab button dabaya jaye.
export default function RouteMapCard({ booking }) {
  const tx = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-800">{tx("Route aur km")}</h2>
          <p className="text-xs text-slate-500">{booking.from_city} → {booking.to_city}</p>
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
