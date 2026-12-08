'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { BOOKING_STATUS, FEATURE_LABELS } from '@/lib/labels';
import { formatDateTime, formatMoney } from '@/lib/format';
import CommissionPanel from '@/components/CommissionPanel';
import RatingPanel from '@/components/RatingPanel';
import RouteMapCard from '@/components/RouteMapCard';
import { distanceKm, getPositionOnce } from '@/lib/location';
import { getPrimed } from '@/lib/bookingCache';
import BookingPreview from '@/components/BookingPreview';
import PaymentPanel from '@/components/PaymentPanel';
import { useT } from '@/lib/i18n/provider';

function Person({ p, fallback }) {
  if (!p) return <span>{fallback}</span>;
  return (
    <span>
      <b>{p.full_name}</b>
      {p.company_name ? ` · ${p.company_name}` : ''}
      {Number(p.rating_count) > 0 && (
        <span className="ml-2 text-amber-600">★ {Number(p.rating_avg).toFixed(1)} ({p.rating_count})</span>
      )}
      {p.city && <span className="ml-2 text-slate-400">{p.city}</span>}
    </span>
  );
}

export default function BookingDetailPage() {
  const tx = useT();
  const { id } = useParams();
  const router = useRouter();
  const session = useSession();

  const [d, setD] = useState(undefined);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [pickVehicle, setPickVehicle] = useState('');
  const [reqMessage, setReqMessage] = useState('');
  const [phone, setPhone] = useState(null);
  const [nearDrop, setNearDrop] = useState(false);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session || !id) return;
    const me = session.user.id;

    const { data: booking, error } = await supabase.from('bookings').select('*').eq('id', id).maybeSingle();
    if (error) return setD({ error: error.message });
    if (!booking) return setD({ notFound: true });

    const [typeRes, agentRes, reqRes, privRes] = await Promise.all([
      supabase.from('vehicle_types').select('id, name').eq('id', booking.vehicle_type_id).maybeSingle(),
      supabase
        .from('public_profiles')
        .select('id, full_name, city, company_name, rating_avg, rating_count')
        .eq('id', booking.agent_id)
        .maybeSingle(),
      supabase.from('booking_requests').select('*').eq('booking_id', id).order('created_at'),
      supabase.from('booking_private').select('*').eq('booking_id', id).maybeSingle(),
    ]);

    const requests = reqRes.data || [];
    const driverIds = [...new Set(requests.map((r) => r.driver_id))];
    if (booking.assigned_driver_id && !driverIds.includes(booking.assigned_driver_id)) {
      driverIds.push(booking.assigned_driver_id);
    }
    const vehicleIds = [...new Set(requests.map((r) => r.vehicle_id))];

    const [dRes, vRes, avRes, myVRes] = await Promise.all([
      driverIds.length
        ? supabase
            .from('public_profiles')
            .select('id, full_name, city, rating_avg, rating_count')
            .in('id', driverIds)
        : Promise.resolve({ data: [] }),
      vehicleIds.length
        ? supabase.from('public_vehicles').select('id, vehicle_type_id, model_name, features').in('id', vehicleIds)
        : Promise.resolve({ data: [] }),
      booking.assigned_vehicle_id
        ? supabase.from('vehicles').select('id, reg_number, model_name').eq('id', booking.assigned_vehicle_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from('vehicles')
        .select('id, reg_number, model_name, features, vehicle_type_id')
        .eq('owner_id', me)
        .eq('status', 'approved')
        .eq('vehicle_type_id', booking.vehicle_type_id),
    ]);

    const required = booking.required_features || [];
    const eligible = (myVRes.data || []).filter((v) => required.every((f) => (v.features || []).includes(f)));

    setD({
      booking,
      typeName: typeRes.data?.name || '',
      agent: agentRes.data,
      requests,
      drivers: Object.fromEntries((dRes.data || []).map((x) => [x.id, x])),
      vehicles: Object.fromEntries((vRes.data || []).map((x) => [x.id, x])),
      assignedVehicle: avRes.data,
      priv: privRes.data,
      eligible,
    });
    setPickVehicle((cur) => cur || (eligible.length === 1 ? eligible[0].id : ''));
  }, [session, id]);

  useEffect(() => {
    load();
  }, [load]);

  // Driver drop location ke paas pahunche to yaad dilao (sirf tab jab location ki permission pehle se di hui ho)
  const startedMine =
    d && d.booking && d.booking.status === 'started' && session && d.booking.assigned_driver_id === session.user.id;
  const dropLat = d && d.booking ? d.booking.to_lat : null;
  const dropLon = d && d.booking ? d.booking.to_lon : null;
  useEffect(() => {
    if (!startedMine || typeof dropLat !== 'number' || typeof dropLon !== 'number') return;
    if (!navigator.permissions || !navigator.permissions.query) return;
    let active = true;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then(async (r) => {
        if (r.state !== 'granted') return;
        const pos = await getPositionOnce(6000);
        if (active && pos && distanceKm(pos, { lat: dropLat, lon: dropLon }) <= 5) setNearDrop(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [startedMine, dropLat, dropLon]);

  const loaded = Boolean(d && d.booking);
  useEffect(() => {
    if (!loaded || !window.location.hash) return;
    const el = document.querySelector(window.location.hash);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [loaded]);

  if (session === undefined || (session && d === undefined)) {
    return <BookingPreview booking={getPrimed(id)} />;
  }
  if (!session) return null;
  if (d.error) return <div className="card text-sm text-red-700">{d.error}</div>;
  if (d.notFound) {
    return (
      <div className="card space-y-3 text-sm text-slate-700">
        <p>{tx("Yeh booking nahi mili, ya aapko isse dekhne ka haq nahi hai.")}</p>
        <Link href="/bookings" className="btn-primary">{tx("Bookings par wapas")}</Link>
      </div>
    );
  }

  const me = session.user.id;
  const { booking, typeName, agent, requests, drivers, vehicles, assignedVehicle, priv, eligible } = d;
  const st = BOOKING_STATUS[booking.status] || BOOKING_STATUS.open;
  const iAmAgent = booking.agent_id === me;
  const iAmAssignedDriver = booking.assigned_driver_id === me;
  const myRequest = requests.find((r) => r.driver_id === me);
  const pct = booking.total_amount > 0 ? (Number(booking.commission) / Number(booking.total_amount)) * 100 : 0;
  const assignedDriver = booking.assigned_driver_id ? drivers[booking.assigned_driver_id] : null;

  async function run(key, fn, okText) {
    setBusy(key);
    setMsg(null);
    const { error } = await fn();
    setBusy('');
    if (error) {
      setMsg({ type: 'err', text: error.message });
      return;
    }
    if (okText) setMsg({ type: 'ok', text: okText });
    await load();
  }

  async function showPhone() {
    setMsg(null);
    const { data, error } = await supabase.rpc('get_counterparty_phone', { p_booking: id });
    if (error) {
      setMsg({ type: 'err', text: error.message });
      return;
    }
    if (!data) {
      setMsg({ type: 'err', text: tx("Phone number is not available for this booking.") });
      return;
    }
    setPhone(data);
  }

  const sendRequest = () =>
    run(
      'request',
      () =>
        supabase.from('booking_requests').insert({
          booking_id: id,
          driver_id: me,
          vehicle_id: pickVehicle,
          message: reqMessage.trim() || null,
        }),
      tx("Aapka request agent ko bhej diya gaya.")
    );
  const withdraw = (requestId) =>
    run('withdraw', () => supabase.from('booking_requests').delete().eq('id', requestId), tx("Request wapas le li."));
  const assign = (requestId) => {
    if (!window.confirm(tx("Is driver ko booking assign karni hai?"))) return Promise.resolve();
    return run(
      'assign',
      async () => {
        const res = await supabase.rpc('assign_booking', { p_request_id: requestId });
        if (!res.error) await supabase.rpc('share_customer_details', { p_booking: id });
        return res;
      },
      tx("Booking assign ho gayi. Customer ki details driver ko chat me bhej di gayi.")
    );
  };
  // Agent cancel: payment hua ho to driver ko wapas (refund)
  const cancelAsAgent = () => {
    if (!window.confirm(tx("Booking cancel karni hai?"))) return Promise.resolve();
    return run('status', () => supabase.rpc('cancel_booking_v2', { p_booking: id }), tx("Booking cancel ho gayi. Agar payment hua tha to driver ko wapas (refund) ho jayega."));
  };
  // Driver cancel: commission wapas nahi milta, booking dobara open ho jati hai
  const cancelAsDriver = () => {
    if (!window.confirm(tx("Booking se hatne par aapka commission wapas nahi milega aur booking dobara open ho jayegi. Pakka hatna hai?"))) return Promise.resolve();
    return run('status', () => supabase.rpc('driver_cancel_booking', { p_booking: id }), tx("Aap booking se hat gaye. Booking dobara open ho gayi."));
  };
  async function finishTrip(rpcName, confirmText, okAgent, okDriver) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy('status');
    setMsg(null);
    const pos = iAmAssignedDriver ? await getPositionOnce() : null;
    const { data, error } = await supabase.rpc(rpcName, { p_booking: id, p_lat: pos ? pos.lat : null, p_lon: pos ? pos.lon : null });
    setBusy('');
    if (error) {
      setMsg({ type: 'err', text: error.message });
      return;
    }
    setNearDrop(false);
    setMsg({ type: 'ok', text: data && data.hold ? okAgent : okDriver });
    await load();
  }
  const completeTrip = () =>
    finishTrip(
      'complete_booking',
      tx("Trip poori ho gayi?"),
      tx("Trip poori mark ho gayi. Driver ke drop confirm karne tak commission hold rahegi."),
      tx("Trip poori ho gayi. Commission 24 ghante baad release hone layak hogi (dispute na hone par).")
    );
  const confirmDrop = () =>
    finishTrip('confirm_drop', tx("Customer drop ho gaya hai?"), '', tx("Drop confirm ho gaya. Commission 24 ghante baad release hone layak hogi."));

  const setStatus = (status, okText, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return Promise.resolve();
    return run('status', () => supabase.rpc('set_booking_status', { p_booking: id, p_status: status }), okText);
  };

  return (
    <div className="space-y-4">
      <Link href={iAmAgent ? '/my-bookings' : '/bookings'} className="text-sm text-brand">{tx("← Bookings")}</Link>

      <div className="card">
        <div className="flex items-start justify-between gap-3">
          <div>
            {(booking.booking_no || booking.trip_type) && (
              <p className="text-xs font-semibold text-slate-500">
                {booking.edited_at ? tx("Badla gaya · ") : ''}
                {booking.booking_no ? tx("ID: TC{0}", [booking.booking_no]) : ''}
                {booking.booking_no && booking.trip_type ? ' · ' : ''}
                {booking.trip_type === 'round_trip' ? tx("Round Trip") : booking.trip_type ? tx("One Way") : ''}
              </p>
            )}
            <h1 className="text-2xl font-bold text-slate-800">
              {booking.from_city} {booking.trip_type === 'round_trip' ? '⇄' : '→'} {booking.to_city}
            </h1>
            <p className="text-sm text-slate-600">
              {typeName} · {formatDateTime(booking.pickup_time)}
              {booking.trip_days > 1 ? tx(" · {0} din", [booking.trip_days]) : ''}
            </p>
          </div>
          <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${st.cls}`}>{tx(st.text)}</span>
        </div>

        {booking.required_features?.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {booking.required_features.map((k) => (
              <span key={k} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                {tx(FEATURE_LABELS[k]) || k}
              </span>
            ))}
          </div>
        )}
        {booking.pickup_address && <p className="mt-2 text-sm text-slate-600">{tx("Pickup:")}{" "}{booking.pickup_address}</p>}
        {booking.note && <p className="mt-1 text-sm text-slate-500">{booking.note}</p>}

        <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">
          <div className="flex justify-between"><span className="text-slate-600">{tx("Driver ka rate")}</span><b>{formatMoney(booking.driver_rate)}</b></div>
          <div className="flex justify-between"><span className="text-slate-600">{tx("Commission")}</span><b>{formatMoney(booking.commission)} <span className="font-normal text-slate-400">({pct.toFixed(0)}%)</span></b></div>
          <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-base"><span className="font-semibold">{tx("Total")}</span><b className="text-brand">{formatMoney(booking.total_amount)}</b></div>
        </div>
      </div>

      <RouteMapCard booking={booking} />

      {msg && (
        <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {tx(msg.text)}
        </p>
      )}

      {!iAmAgent && (
        <div className="card text-sm">
          <p className="text-slate-500">{tx("Agent")}</p>
          <p className="mt-1"><Person p={agent} fallback="Agent" /></p>
          <Link href={`/messages/${booking.agent_id}?booking=${booking.id}`} className="btn-ghost mt-3">
            {tx("Agent se chat karein")}</Link>
        </div>
      )}

      {/* Driver ka hissa */}
      {!iAmAgent && booking.status === 'open' && !myRequest && (
        <div id="accept" className="card scroll-mt-20 space-y-3">
          <h2 className="font-semibold text-slate-800">{tx("Yeh booking lena chahte hain?")}</h2>
          {eligible.length === 0 ? (
            <p className="text-sm text-amber-800">
              {tx("Aapke paas is booking ke liye match karti approved gaadi nahi hai (")}{typeName}
              {booking.required_features?.length ? tx(" aur zaroori suvidhayen") : ''}).{' '}
              <Link href="/vehicles" className="font-semibold underline">{tx("Meri gaadiyan")}</Link>
            </p>
          ) : (
            <>
              {eligible.length > 1 && (
                <div>
                  <label className="label" htmlFor="pv">{tx("Kaun si gaadi se?")}</label>
                  <select id="pv" className="input" value={pickVehicle} onChange={(e) => setPickVehicle(e.target.value)}>
                    <option value="">{tx("Chunein...")}</option>
                    {eligible.map((v) => (
                      <option key={v.id} value={v.id}>{v.reg_number}{v.model_name ? ` - ${v.model_name}` : ''}</option>
                    ))}
                  </select>
                </div>
              )}
              {eligible.length === 1 && (
                <p className="text-sm text-slate-600">{tx("Gaadi:")}{" "}<b>{eligible[0].reg_number}</b></p>
              )}
              <input
                className="input"
                placeholder={tx("Agent ke liye chhota message (optional)")}
                value={reqMessage}
                onChange={(e) => setReqMessage(e.target.value)}
              />
              <p className="text-xs text-slate-500">
                {tx("Commission")}{" "}{formatMoney(booking.commission)} {" "}{tx("assign hone ke baad agent ko dena hoga.")}</p>
              <button disabled={busy === 'request' || !pickVehicle} onClick={sendRequest} className="btn-primary w-full">
                {busy === 'request' ? tx("Bhej raha hai...") : tx("Main yeh booking lunga")}
              </button>
            </>
          )}
        </div>
      )}

      {!iAmAgent && myRequest && booking.status === 'open' && (
        <div className="card text-sm">
          <p className="text-green-700">{tx("Aapka request bhej diya gaya hai. Agent ke assign karne ka intezaar karein.")}</p>
          <button onClick={() => withdraw(myRequest.id)} disabled={busy === 'withdraw'} className="btn-ghost mt-3">
            {tx("Request wapas lein")}</button>
        </div>
      )}

      {!iAmAgent && !iAmAssignedDriver && myRequest && booking.status !== 'open' && (
        <div className="card text-sm text-slate-600">{tx("Yeh booking kisi aur driver ko assign ho gayi ya band ho gayi.")}</div>
      )}

      {/* Agent ka hissa: requests */}
      {iAmAgent && booking.status === 'open' && (
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800">
            {tx("Drivers ke requests")}{" "}<span className="text-sm font-normal text-slate-400">({requests.length})</span>
          </h2>
          {requests.length === 0 && (
            <div className="card text-center text-sm text-slate-500">{tx("Abhi kisi driver ne accept nahi kiya.")}</div>
          )}
          {requests.map((r) => {
            const v = vehicles[r.vehicle_id];
            return (
              <div key={r.id} className="card text-sm">
                <p><Person p={drivers[r.driver_id]} fallback="Driver" /></p>
                {v && (
                  <p className="mt-1 text-slate-600">
                    {typeName}{v.model_name ? ` · ${v.model_name}` : ''}
                    {v.features?.length > 0 && ` · ${v.features.map((k) => FEATURE_LABELS[k] || k).join(', ')}`}
                  </p>
                )}
                {r.message && <p className="mt-1 text-slate-500">“{r.message}”</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={`/messages/${r.driver_id}?booking=${booking.id}`} className="btn-ghost">{tx("Chat")}</Link>
                  <button onClick={() => assign(r.id)} disabled={busy === 'assign'} className="btn-primary">
                    {busy === 'assign' ? tx("Ruko...") : tx("Assign karein")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Assign hone ke baad */}
      {['assigned', 'started', 'completed'].includes(booking.status) && (iAmAgent || iAmAssignedDriver) && (
        <div className="card space-y-2 text-sm">
          <h2 className="font-semibold text-slate-800">{tx("Assign hua driver aur gaadi")}</h2>
          <p><Person p={assignedDriver} fallback="Driver" /></p>
          {assignedVehicle && (
            <p className="text-slate-600">
              {tx("Gaadi:")}{" "}<b>{assignedVehicle.reg_number}</b>{assignedVehicle.model_name ? ` · ${assignedVehicle.model_name}` : ''}
            </p>
          )}
          {priv && (priv.customer_name || priv.customer_phone) && (
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{tx("Customer")}</p>
              <p className="font-medium">{priv.customer_name || '—'}</p>
              {priv.customer_phone && <p className="text-slate-700">+{priv.customer_phone}</p>}
            </div>
          )}
          <Link
            href={`/messages/${iAmAgent ? booking.assigned_driver_id : booking.agent_id}?booking=${booking.id}`}
            className="btn-ghost"
          >
            {tx("Chat karein")}</Link>
          {iAmAgent || iAmAssignedDriver ? (
            <div className="flex flex-wrap gap-2 pt-1">
              {phone ? (
                <>
                  <a href={`tel:+${phone}`} className="btn-primary">{tx("Call +")}{phone}</a>
                  <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" className="btn-ghost">{tx("WhatsApp")}</a>
                </>
              ) : (
                <button onClick={showPhone} className="btn-ghost">{tx("Show contact number")}</button>
              )}
              <Link href={`/invoices/new?booking=${booking.id}`} className="btn-accent">{tx("Create invoice / bill")}</Link>
            </div>
          ) : null}
        </div>
      )}

      <div id="payment" className="scroll-mt-20">
        <PaymentPanel
          booking={booking}
          me={me}
          fallback={
            (iAmAgent || iAmAssignedDriver) && ['assigned', 'started', 'completed'].includes(booking.status) ? (
              <CommissionPanel booking={booking} me={me} agentName={agent?.full_name} />
            ) : null
          }
        />
      </div>

      {(iAmAgent || iAmAssignedDriver) && booking.status === 'completed' && (
        <RatingPanel booking={booking} me={me} />
      )}

      {nearDrop && booking.status === 'started' && (
        <div className="rounded-2xl bg-green-50 px-4 py-3 text-sm text-green-800">
          {tx("Aap drop location ke paas hain. Customer drop ho gaya ho to neeche")}{" "}<b>{tx("Trip poori hui")}</b> {" "}{tx("dabayein.")}</div>
      )}

      {iAmAssignedDriver && booking.status === 'completed' && booking.payment_hold && (
        <div className="card space-y-2 bg-amber-50">
          <p className="text-sm text-amber-900">
            {tx("Agent ne trip poori mark ki hai. Customer drop ho gaya ho to confirm karein. Agar nahi hua, to neeche Commission section se dispute karein.")}</p>
          <button onClick={confirmDrop} disabled={busy === 'status'} className="btn-primary">
            {tx("Haan, customer drop ho gaya")}</button>
        </div>
      )}

      {(iAmAgent || iAmAssignedDriver) && booking.status === 'completed' && (booking.payment_hold || booking.release_after) && (
        <div className={`card space-y-1 text-sm ${booking.payment_hold ? 'bg-amber-50' : ''}`}>
          <h2 className="font-semibold text-slate-800">{tx("Commission release")}</h2>
          {booking.payment_hold ? (
            <p className="text-slate-700">
              {tx("Commission hold par hai, driver ke drop confirm karne ka intezaar hai")}{booking.hold_until ? tx(" ({0} tak)", [formatDateTime(booking.hold_until)]) : ''}.
            </p>
          ) : (
            <p className="text-slate-700">
              {formatDateTime(booking.release_after)} {" "}{tx("ke baad commission release hone layak hogi, agar tab tak koi dispute na ho.")}</p>
          )}
          {booking.drop_distance_km !== null && booking.drop_distance_km !== undefined && (
            <p className="text-xs text-slate-500">
              {booking.drop_verified
                ? tx("Drop location verified ✓")
                : tx("Driver ki location drop se ~{0} km door thi", [Math.round(Number(booking.drop_distance_km))])}
            </p>
          )}
        </div>
      )}

      {/* Status buttons */}
      <div className="flex flex-wrap gap-2">
        {iAmAssignedDriver && booking.status === 'assigned' && (
          <button onClick={() => setStatus('started', tx("Trip start ho gayi."))} disabled={busy === 'status'} className="btn-primary">
            {tx("Trip start karein")}</button>
        )}
        {(iAmAgent || iAmAssignedDriver) && booking.status === 'started' && (
          <button onClick={completeTrip} disabled={busy === 'status'} className="btn-primary">
            {tx("Trip poori hui")}</button>
        )}
        {iAmAgent && booking.status === 'open' && (
          <Link href={`/bookings/${id}/edit`} className="btn-dark">
            {tx("Booking edit karein")}</Link>
        )}
        {iAmAgent && ['open', 'assigned'].includes(booking.status) && (
          <button
            onClick={cancelAsAgent}
            disabled={busy === 'status'}
            className="btn-ghost text-red-600"
          >
            {tx("Booking cancel karein")}</button>
        )}
        {iAmAssignedDriver && booking.status === 'assigned' && (
          <button onClick={cancelAsDriver} disabled={busy === 'status'} className="btn-ghost text-red-600">
            {tx("Booking se hat jayein")}
          </button>
        )}
      </div>
    </div>
  );
}
