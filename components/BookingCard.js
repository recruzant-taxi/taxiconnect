'use client';

import Link from 'next/link';
import { primeBooking } from '@/lib/bookingCache';
import { BOOKING_STATUS, FEATURE_LABELS } from '@/lib/labels';
import { formatDateTime, formatMoney } from '@/lib/format';
import { distanceText } from '@/lib/location';
import { formatDuration } from '@/lib/maps';
import { useT } from '@/lib/i18n/provider';

export default function BookingCard({ booking, typeName, footer, distance, actions }) {
  const tx = useT();
  const st = BOOKING_STATUS[booking.status] || BOOKING_STATUS.open;
  const round = booking.trip_type === 'round_trip';
  const near = distance !== undefined ? distanceText(distance, tx) : '';
  return (
    <div className="overflow-hidden rounded-3xl bg-white shadow-[0_2px_10px_rgba(11,58,143,0.08)]">
    <Link
      href={`/bookings/${booking.id}`}
      onClick={() => primeBooking(booking)}
      className="block p-4 active:bg-slate-50"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-500">
          {booking.booking_no ? tx("ID: TC{0}", [booking.booking_no]) : tx("Booking")}
        </p>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${st.cls}`}>{tx(st.text)}</span>
      </div>
      <p className="mt-1 text-sm font-semibold text-red-500">
        {formatDateTime(booking.pickup_time)}
        {booking.trip_days > 1 ? tx(" · {0} din", [booking.trip_days]) : ''}
      </p>

      <div className="mt-3 flex items-center gap-2 text-base font-bold text-slate-800">
        <span className="min-w-0 flex-1 truncate">{booking.from_city}</span>
        <span className="flex flex-1 flex-col items-center text-[11px] font-semibold text-slate-500">
          <span>{round ? tx("Round Trip ⇄") : tx("One Way →")}</span>
          <span className="w-full border-t-2 border-dotted border-accent" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate text-right">{booking.to_city}</span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-brand-light px-3 py-0.5 text-xs font-semibold text-brand">{typeName || tx("Gaadi")}</span>
        {booking.required_features?.map((k) => (
          <span key={k} className="rounded-full bg-surface px-2.5 py-0.5 text-xs text-slate-600">
            {tx(FEATURE_LABELS[k]) || k}
          </span>
        ))}
        {near && <span className="rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-700">📍 {near}</span>}
        {booking.route_km != null && (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            🛣️ ~{Math.round(Number(booking.route_km))} km
            {booking.route_minutes != null ? ` · ${formatDuration(Number(booking.route_minutes), tx)}` : ''}
          </span>
        )}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="stat"><p className="text-sm font-bold text-slate-900">{formatMoney(booking.total_amount)}</p><p className="text-[11px] text-slate-500">{tx("Total")}</p></div>
        <div className="stat"><p className="text-sm font-bold text-green-700">{formatMoney(booking.driver_rate)}</p><p className="text-[11px] text-slate-500">{tx("Driver ka rate")}</p></div>
        <div className="stat"><p className="text-sm font-bold text-red-500">{formatMoney(booking.commission)}</p><p className="text-[11px] text-slate-500">{tx("Commission")}</p></div>
      </div>
      {footer && <p className="mt-2 text-xs text-slate-500">{footer}</p>}
    </Link>
    {actions}
    </div>
  );
}
