'use client';

import { formatDateTime, formatMoney } from '@/lib/format';
import CardSkeleton from '@/components/Skeleton';
import { useT } from '@/lib/i18n/provider';

// Detail page ke data aane tak, jis card par tap kiya wahi jaankari turant dikhata hai
export default function BookingPreview({ booking }) {
  const tx = useT();
  if (!booking) return <CardSkeleton count={2} />;
  const round = booking.trip_type === 'round_trip';
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="card space-y-3">
        <p className="text-xs font-semibold text-slate-500">
          {booking.booking_no ? tx("ID: TC{0}", [booking.booking_no]) : tx("Booking")}
          {booking.trip_type ? ` · ${round ? 'Round Trip' : 'One Way'}` : ''}
        </p>
        <h1 className="text-2xl font-bold text-slate-800">
          {booking.from_city} {round ? '⇄' : '→'} {booking.to_city}
        </h1>
        <p className="text-sm font-semibold text-red-500">{formatDateTime(booking.pickup_time)}</p>
        <div className="grid grid-cols-3 gap-2">
          <div className="stat"><p className="text-sm font-bold text-slate-900">{formatMoney(booking.total_amount)}</p><p className="text-[11px] text-slate-500">{tx("Total")}</p></div>
          <div className="stat"><p className="text-sm font-bold text-green-700">{formatMoney(booking.driver_rate)}</p><p className="text-[11px] text-slate-500">{tx("Driver ka rate")}</p></div>
          <div className="stat"><p className="text-sm font-bold text-red-500">{formatMoney(booking.commission)}</p><p className="text-[11px] text-slate-500">{tx("Commission")}</p></div>
        </div>
      </div>
      <div className="animate-pulse space-y-3">
        <div className="h-24 rounded-3xl bg-white" />
        <div className="h-16 rounded-3xl bg-white" />
      </div>
    </div>
  );
}
