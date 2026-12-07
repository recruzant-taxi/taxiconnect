
'use client';

import RouteMap from '@/components/RouteMap';

export default function MapModal({
  open,
  onClose,
  from,
  to,
  pickupAddress,
  tripDays,
  fromCoord,
  toCoord,
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Route map"
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-800">
              {from || 'Pickup'} → {to || 'Destination'}
            </h2>
            <p className="text-xs text-slate-500">
              Route map and distance
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close map"
            className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200"
          >
            Close ✕
          </button>
        </div>

        <RouteMap
          from={from || ''}
          to={to || ''}
          pickupAddress={pickupAddress || ''}
          tripDays={tripDays || 1}
          fromCoord={fromCoord || null}
          toCoord={toCoord || null}
        />
      </div>
    </div>
  );
}
