'use client';

import NotifyToggle from '@/components/NotifyToggle';

// Market ke upar: title, Alerts toggle aur aapki location
export default function MarketHeader({ loc, onRefreshLocation }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-800">Market</h1>
        <NotifyToggle />
      </div>
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-white px-3 py-2 text-xs shadow-sm">
        <span className="text-slate-600">
          📍{' '}
          {loc === undefined
            ? 'Aapki location dhundh raha hai...'
            : loc
            ? `${loc.label}${loc.source === 'city' ? ' (profile ka shehar)' : ''}: yahan se jaane wali pehle`
            : 'Location nahi mili, latest pehle dikh rahi hain'}
        </span>
        <button onClick={() => onRefreshLocation(true)} className="shrink-0 font-semibold text-brand underline">
          {loc ? 'Dobara' : 'Location on karein'}
        </button>
      </div>
    </div>
  );
}
