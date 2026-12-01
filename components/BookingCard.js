import Link from 'next/link';
import { BOOKING_STATUS, FEATURE_LABELS } from '@/lib/labels';
import { formatDateTime, formatMoney } from '@/lib/format';

export default function BookingCard({ booking, typeName, footer }) {
  const st = BOOKING_STATUS[booking.status] || BOOKING_STATUS.open;
  return (
    <Link href={`/bookings/${booking.id}`} className="card block transition hover:border-brand">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-lg font-bold text-slate-800">
            {booking.from_city} → {booking.to_city}
          </p>
          <p className="text-sm text-slate-600">
            {typeName || 'Gaadi'} · {formatDateTime(booking.pickup_time)}
            {booking.trip_days > 1 ? ` · ${booking.trip_days} din` : ''}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${st.cls}`}>{st.text}</span>
      </div>

      {booking.required_features?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {booking.required_features.map((k) => (
            <span key={k} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
              {FEATURE_LABELS[k] || k}
            </span>
          ))}
        </div>
      )}

      <p className="mt-3 text-sm text-slate-600">
        {formatMoney(booking.driver_rate)} + {formatMoney(booking.commission)} commission ={' '}
        <span className="font-bold text-slate-900">{formatMoney(booking.total_amount)}</span>
      </p>
      {footer && <p className="mt-1 text-xs text-slate-500">{footer}</p>}
    </Link>
  );
}
