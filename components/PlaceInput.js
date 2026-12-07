'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { olaGeocode, searchPlaces } from '@/lib/olaRoute';
import { useT } from '@/lib/i18n/provider';

// Jagah ka naam likhte hi suggestions (Google Maps jaise, Ola Maps se). Chunne par jagah ka sahi coordinate milta hai,
// jisse km lagbhag sahi aata hai. Suggestions na aayein to bhi seedha likhkar aage badh sakte hain.
//   value / onChange(text): input ka text
//   onPick({ text, full, lat, lon }): suggestion chunne par
//   picked: true ho to input me ✓ dikhta hai (jagah chuni ja chuki hai)
export default function PlaceInput({ id, value, onChange, onPick, picked = false, placeholder, required = false }) {
  const tx = useT();
  const listId = useId();
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typed = useRef(false); // sirf user ke type karne par search (pehle se bhare text par nahi)
  const skip = useRef(false); // suggestion chunne ke turant baad dobara search nahi
  const reqId = useRef(0);

  useEffect(() => {
    if (skip.current) {
      skip.current = false;
      return undefined;
    }
    if (!typed.current) return undefined;
    const q = (value || '').trim();
    if (q.length < 3) {
      setItems([]);
      setOpen(false);
      return undefined;
    }
    const my = ++reqId.current;
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      const res = await searchPlaces(q, ctl.signal);
      if (my !== reqId.current) return;
      setItems(res);
      setActive(-1);
      setOpen(res.length > 0);
    }, 300);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [value]);

  function handleChange(e) {
    typed.current = true;
    onChange(e.target.value);
  }

  async function pick(item) {
    skip.current = true;
    setOpen(false);
    setItems([]);
    onChange(item.short || item.text);
    let { lat, lon } = item;
    if (lat === null || lat === undefined) {
      const g = await olaGeocode(item.text);
      if (g) ({ lat, lon } = g);
    }
    onPick({ text: item.short || item.text, full: item.text, lat: lat ?? null, lon: lon ?? null });
  }

  function onKeyDown(e) {
    if (!open || items.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i <= 0 ? items.length - 1 : i - 1));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      pick(items[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <input
        id={id}
        className="input pr-8"
        value={value}
        onChange={handleChange}
        onKeyDown={onKeyDown}
        onFocus={() => items.length > 0 && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        required={required}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
      />
      {picked && (
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-green-600" title={tx("Location selected")} aria-label={tx("Location selected")}>
          ✓
        </span>
      )}
      {open && items.length > 0 && (
        <ul id={listId} role="listbox" className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {items.map((it, i) => (
            <li
              key={`${it.id}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault(); // input ka focus na jaye
                pick(it);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-2 ${i === active ? 'bg-brand-light' : ''}`}
            >
              <span className="block truncate text-sm font-semibold text-slate-800">{it.main}</span>
              {it.secondary && <span className="block truncate text-xs text-slate-500">{it.secondary}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
