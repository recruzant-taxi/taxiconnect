'use client';

import NotifyToggle from '@/components/NotifyToggle';
import { useT } from '@/lib/i18n/provider';

// Market ke upar: title, Alerts toggle aur aapki location
export default function MarketHeader({ loc, onRefreshLocation }) {
  const tx = useT();
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-800">{tx("Market")}</h1>
        <NotifyToggle />
      </div>
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-white px-3 py-2 text-xs shadow-sm">
        <span className="text-slate-600">
          📍{' '}
          {loc === undefined
            ? tx("Aapki location dhundh raha hai...")
            : loc
            ? tx("{0}{1}: yahan se jaane wali pehle", [tx(loc.label), loc.source === 'city' ? tx(' (profile ka shehar)') : ''])
            : tx("Location nahi mili, latest pehle dikh rahi hain")}
        </span>
        <button onClick={() => onRefreshLocation(true)} className="shrink-0 font-semibold text-brand underline">
          {loc ? tx("Dobara") : tx("Location on karein")}
        </button>
      </div>
    </div>
  );
}
