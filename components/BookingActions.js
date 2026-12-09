'use client';

import { useState } from 'react';
import Link from 'next/link';
import MapModal from '@/components/MapModal';

// Market card ke neeche: Map, Chat, Accept
export default function BookingActions({ booking, me }) {
  const [map, setMap] = useState(false);
  const mine = booking.agent_id === me;
  const open = booking.status === 'open';
  return (
    <>
      <div className="grid grid-cols-3 gap-2 border-t border-slate-100 px-4 py-3">
        <button onClick={() => setMap(true)} className="btn-ghost px-2 py-2 text-xs">View map</button>
        {mine ? (
          <>
            <Link href={`/bookings/${booking.id}`} className="btn-ghost px-2 py-2 text-xs">Details</Link>
            {open ? (
              <Link href={`/bookings/${booking.id}/edit`} className="btn-dark px-2 py-2 text-xs">Edit</Link>
            ) : (
              <span />
            )}
          </>
        ) : (
          <>
            {open ? (
              <Link href={`/messages/${booking.agent_id}?booking=${booking.id}`} className="btn-ghost px-2 py-2 text-xs">Chat</Link>
            ) : (
              <Link href={`/bookings/${booking.id}`} className="btn-ghost px-2 py-2 text-xs">Details</Link>
            )}
            {open ? (
              <Link href={`/bookings/${booking.id}#accept`} className="btn-primary px-2 py-2 text-xs">Accept</Link>
            ) : (
              <span className="rounded-2xl bg-green-50 px-2 py-2 text-center text-xs font-semibold text-green-700">Assigned</span>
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
      />
    </>
  );
}
