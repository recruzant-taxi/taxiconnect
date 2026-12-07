'use client';

import RouteMap from '@/components/RouteMap';
import { useT } from '@/lib/i18n/provider';

// Card ya chat se map ek popup me: route aur km
export default function MapModal({ open, onClose, from, to, pickupAddress, tripDays, fromCoord, toCoord }) {
  const tx = useT();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50" onClick={onClose}>
      <div
        className="mx-auto max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-white p-4 pb-8 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={tx("Route map")}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-slate-800">{from}{to ? ` → ${to}` : ''}</h2>
          <button onClick={onClose} aria-label={tx("Band karein")} className="rounded-full px-2 py-1 text-2xl leading-none text-slate-500">
            ×
          </button>
        </div>
        {to ? (
          <RouteMap from={from} to={to} pickupAddress={pickupAddress} tripDays={tripDays} fromCoord={fromCoord} toCoord={toCoord} />
        ) : (
          <p className="text-sm text-slate-500">{tx("Is post me drop shehar nahi hai, isliye route nahi dikha sakte.")}</p>
        )}
      </div>
    </div>
  );
}
