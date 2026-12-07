'use client';

import { useState } from 'react';
import Link from 'next/link';
import MapModal from '@/components/MapModal';
import { useT } from '@/lib/i18n/provider';

// Market card ke neeche: Map, Chat, Accept
export default function BookingActions({ booking, me, canAccept = true }) {
  const tx = useT();
  const [map, setMap] = useState(false);
  const mine = booking.agent_id === me;
  const open = booking.status === 'open';
  return (
    <>
      <div className="grid grid-cols-3 gap-2 border-t border-slate-100 px-4 py-3">
        <button onClick={() => setMap(true)} className="btn-ghost px-2 py-2 text-xs">{tx("Map dekhein")}</button>
        {mine ? (
          <>
            <Link href={`/bookings/${booking.id}`} className="btn-ghost px-2 py-2 text-xs">{tx("Details")}</Link>
            {open ? (
              <Link href={`/bookings/${booking.id}/edit`} className="btn-dark px-2 py-2 text-xs">{tx("Edit")}</Link>
            ) : (
              <span />
            )}
          </>
        ) : (
          <>
            <Link href={`/messages/${booking.agent_id}?booking=${booking.id}`} className="btn-ghost px-2 py-2 text-xs">{tx("Chat")}</Link>
            {open && canAccept ? (
              <Link href={`/bookings/${booking.id}#accept`} className="btn-primary px-2 py-2 text-xs">{tx("Accept")}</Link>
            ) : (
              <Link href={`/bookings/${booking.id}`} className="btn-dark px-2 py-2 text-xs">{tx("Dekhein")}</Link>
            )}
          </>
        )}
      </div>
      <MapModal
        open={map}
        onClose={() => setMap(false)}
        from={booking.from_city}
        to={booking.to_city}
        pickupAddress={booking.pickup_address}
        tripDays={booking.trip_days}
        fromCoord={{ lat: booking.from_lat, lon: booking.from_lon }}
        toCoord={{ lat: booking.to_lat, lon: booking.to_lon }}
      />
    </>
  );
}
