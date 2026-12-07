'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { FEATURE_LABELS, VEHICLE_ROLES } from '@/lib/labels';
import { formatDateTime, formatMoney } from '@/lib/format';
import MarketTabs from '@/components/MarketTabs';
import MarketHeader from '@/components/MarketHeader';
import MapModal from '@/components/MapModal';
import CardSkeleton from '@/components/Skeleton';
import { useMyLocation } from '@/lib/useMyLocation';
import { useInfinite } from '@/lib/useInfinite';
import { sortByNearest, distanceText } from '@/lib/location';
import { useT } from '@/lib/i18n/provider';

export default function AvailabilityBoardPage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);
  const { loc, refresh } = useMyLocation(profile);
  const [locWaitOver, setLocWaitOver] = useState(false);
  const [mapFor, setMapFor] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => setLocWaitOver(true), 2500);
    return () => clearTimeout(t);
  }, []);

  const [items, setItems] = useState(undefined);
  const [people, setPeople] = useState({});
  const [vehicleInfo, setVehicleInfo] = useState({});
  const [types, setTypes] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [msg, setMsg] = useState(null);

  const [fromCity, setFromCity] = useState('');
  const [toCity, setToCity] = useState('');
  const [typeId, setTypeId] = useState('');

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session) return;

    const { data, error } = await supabase
      .from('vehicle_availability')
      .select('*')
      .eq('status', 'active')
      .gt('available_till', new Date().toISOString())
      .order('available_from', { ascending: true })
      .limit(200);

    if (error) {
      setLoadError(error.message);
      setItems([]);
      return;
    }
    setLoadError('');
    const list = data || [];

    const driverIds = [...new Set(list.map((i) => i.driver_id))];
    const vehicleIds = [...new Set(list.map((i) => i.vehicle_id))];

    const [p, v, t] = await Promise.all([
      driverIds.length
        ? supabase
            .from('public_profiles')
            .select('id, full_name, city, rating_avg, rating_count')
            .in('id', driverIds)
        : Promise.resolve({ data: [] }),
      vehicleIds.length
        ? supabase
            .from('public_vehicles')
            .select('id, vehicle_type_id, model_name, features')
            .in('id', vehicleIds)
        : Promise.resolve({ data: [] }),
      supabase.from('vehicle_types').select('id, name').order('sort_order'),
    ]);

    setPeople(Object.fromEntries((p.data || []).map((x) => [x.id, x])));
    setVehicleInfo(Object.fromEntries((v.data || []).map((x) => [x.id, x])));
    setTypes(t.data || []);
    setItems(list);
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  const ranked = useMemo(() => {
    const list = (items || []).filter((it) => {
      if (fromCity.trim() && !it.from_city.toLowerCase().includes(fromCity.trim().toLowerCase())) return false;
      if (toCity.trim() && it.to_city && !it.to_city.toLowerCase().includes(toCity.trim().toLowerCase())) return false;
      if (typeId && vehicleInfo[it.vehicle_id]?.vehicle_type_id !== Number(typeId)) return false;
      return true;
    });
    return sortByNearest(list, loc, {
      lat: (x) => x.lat,
      lon: (x) => x.lon,
      city: (x) => x.from_city,
      created: (x) => x.created_at || x.available_from,
    });
  }, [items, fromCity, toCity, typeId, vehicleInfo, loc]);

  const { shown, ref, hasMore } = useInfinite(ranked.length);

  if (session === undefined || (session && profile === undefined)) {
    return <p className="py-10 text-center text-slate-500">{tx("Load ho raha hai...")}</p>;
  }
  if (!session) return null;

  const typeName = (id) => types.find((t) => t.id === id)?.name || '';
  const canPost = Boolean(profile);
  const canOffer = Boolean(profile); // ab har user booking post kar sakta hai

  async function cancelPost(id) {
    if (!window.confirm(tx("Is post ko hatana hai?"))) return;
    const { error } = await supabase
      .from('vehicle_availability')
      .update({ status: 'cancelled' })
      .eq('id', id);
    if (error) {
      setMsg({ type: 'err', text: error.message });
      return;
    }
    setMsg({ type: 'ok', text: tx("Post hata di gayi.") });
    await load();
  }

  return (
    <div className="space-y-4">
      <MarketHeader loc={loc} onRefreshLocation={refresh} />
      <MarketTabs active="free" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-800">{tx("Khali gaadiyan")}</h2>
        {canPost && (
          <Link href="/availability/new" className="btn-accent">
            {tx("+ Meri khali gaadi post karein")}</Link>
        )}
      </div>

      <div className="card grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="f_from">{tx("Kahan se")}</label>
          <input
            id="f_from"
            className="input"
            value={fromCity}
            onChange={(e) => setFromCity(e.target.value)}
            placeholder={tx("jaise Delhi")}
          />
        </div>
        <div>
          <label className="label" htmlFor="f_to">{tx("Kahan tak")}</label>
          <input
            id="f_to"
            className="input"
            value={toCity}
            onChange={(e) => setToCity(e.target.value)}
            placeholder={tx("jaise Haridwar")}
          />
        </div>
        <div>
          <label className="label" htmlFor="f_type">{tx("Gaadi ka type")}</label>
          <select id="f_type" className="input" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            <option value="">{tx("Sabhi")}</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
      </div>

      {msg && (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${
            msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          }`}
        >
          {tx(msg.text)}
        </p>
      )}
      {loadError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}

      {items === undefined || (loc === undefined && !locWaitOver) ? (
        <CardSkeleton />
      ) : ranked.length === 0 ? (
        <div className="card text-center text-sm text-slate-500">
          {tx("Abhi koi khali gaadi nahi mili. Filter badal kar dekhein ya baad me aayein.")}</div>
      ) : (
        <div className="space-y-3">
          {ranked.slice(0, shown).map(({ x: it, d }) => {
            const driver = people[it.driver_id];
            const veh = vehicleInfo[it.vehicle_id];
            const mine = it.driver_id === session.user.id;
            return (
              <div key={it.id} className="card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-bold text-slate-800">
                      {it.from_city} {it.to_city ? `→ ${it.to_city}` : tx("→ kahin bhi")}
                    </p>
                    <p className="text-sm text-slate-600">
                      {veh ? typeName(veh.vehicle_type_id) : tx("Gaadi")}
                      {veh?.model_name ? ` · ${veh.model_name}` : ''}
                    </p>
                  </div>
                  {mine && (
                    <span className="rounded-full bg-brand-light px-3 py-1 text-xs font-semibold text-brand">
                      {tx("Aapki post")}</span>
                  )}
                </div>

                {distanceText(d, tx) && <p className="mt-1 text-xs font-semibold text-green-700">📍 {distanceText(d, tx)}</p>}

                {veh?.features?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {veh.features.map((k) => (
                      <span key={k} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                        {tx(FEATURE_LABELS[k]) || k}
                      </span>
                    ))}
                  </div>
                )}

                <p className="mt-3 text-sm text-slate-600">
                  {formatDateTime(it.available_from)} {" "}{tx("se")}{" "}{formatDateTime(it.available_till)} {" "}{tx("tak")}</p>
                {it.expected_price !== null && (
                  <p className="mt-1 text-sm font-semibold text-slate-800">
                    {tx("Expected rate:")}{" "}{formatMoney(it.expected_price)}
                  </p>
                )}
                {it.note && <p className="mt-1 text-sm text-slate-500">{it.note}</p>}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <p className="text-sm text-slate-600">
                    {driver ? driver.full_name : tx("Driver")}
                    {driver && Number(driver.rating_count) > 0 && (
                      <span className="ml-2 text-amber-600">
                        ★ {Number(driver.rating_avg).toFixed(1)} ({driver.rating_count})
                      </span>
                    )}
                    {driver?.city && <span className="ml-2 text-slate-400">{driver.city}</span>}
                  </p>
                  {mine ? (
                    <button onClick={() => cancelPost(it.id)} className="text-sm font-semibold text-red-600">
                      {tx("Hatayein")}</button>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {it.to_city && (
                        <button onClick={() => setMapFor(it)} className="btn-ghost">
                          {tx("Map")}</button>
                      )}
                      <Link href={`/messages/${it.driver_id}?availability=${it.id}`} className="btn-ghost">
                        {tx("Chat")}</Link>
                      {canOffer && (
                        <Link href={`/messages/${it.driver_id}?availability=${it.id}&share=1`} className="btn-primary">
                          {tx("Booking share karein")}</Link>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {hasMore && <div ref={ref} className="py-4 text-center text-xs text-slate-400">{tx("Aur gaadiyan load ho rahi hain...")}</div>}
        </div>
      )}
      <MapModal open={Boolean(mapFor)} onClose={() => setMapFor(null)} from={mapFor ? mapFor.from_city : ''} to={mapFor ? mapFor.to_city : ''} tripDays={1} fromCoord={mapFor ? { lat: mapFor.lat, lon: mapFor.lon } : null} />
    </div>
  );
}
