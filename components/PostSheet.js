'use client';

import Link from 'next/link';

// + button dabane par neeche se khulne wali sheet
export default function PostSheet({ open, onClose, canBooking, canFreeVehicle }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/40" onClick={onClose}>
      <div
        className="mx-auto w-full max-w-3xl rounded-t-3xl bg-white px-5 pb-8 pt-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Naya post"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-800">Post</h2>
          <button onClick={onClose} aria-label="Band karein" className="rounded-full px-2 py-1 text-xl text-slate-500">
            ×
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {canBooking && (
            <Link href="/bookings/new" onClick={onClose} className="btn-primary py-4">
              Nayi booking
            </Link>
          )}
          {canFreeVehicle && (
            <Link href="/availability/new" onClick={onClose} className="btn-dark py-4">
              Khali gaadi
            </Link>
          )}
        </div>
        {!canBooking && !canFreeVehicle && (
          <p className="mt-4 text-sm text-slate-500">Is account se post nahi kiya ja sakta.</p>
        )}
      </div>
    </div>
  );
}
