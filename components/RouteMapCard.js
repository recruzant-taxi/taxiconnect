
'use client';

import RouteMap from '@/components/RouteMap';

export default function RouteMapCard({ booking }) {
  if (!booking) return null;

  const from = booking.from_city || '';
  const to = booking.to_city || '';

  if (!from && !to && !booking.pickup_address) return null;

  return (
    <section className="card space-y-3">
      <div>
        <h2 className="text-lg font-bold text-slate-800">
          Route Map
        </h2>
        <p className="text-sm text-slate-600">
          {from || 'Pickup'} → {to || 'Destination'}
        </p>
      </div>

      <RouteMap
        from={from}
        to={to}
        pickupAddress={booking.pickup_address || ''}
        tripDays={booking.trip_days || 1}
        fromCoord={
          booking.from_lat != null && booking.from_lon != null
            ? { lat: Number(booking.from_lat), lon: Number(booking.from_lon) }
            : null
        }
        toCoord={
          booking.to_lat != null && booking.to_lon != null
            ? { lat: Number(booking.to_lat), lon: Number(booking.to_lon) }
            : null
        }
      />
    </section>
  );
}
