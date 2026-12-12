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
import { isQuotes, effectiveRate } from '@/lib/rates';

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
  const { id } = useParams();
  const router = useRouter();
  const session = useSession();

  const [d, setD] = useState(undefined);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [pickVehicle, setPickVehicle] = useState('');
  const [reqMessage, setReqMessage] = useState('');
  const [myQuote, setMyQuote] = useState('');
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
        <p>This booking was not found, or you do not have permission to view it.</p>
        <Link href="/bookings" className="btn-primary">Back to bookings</Link>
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
      setMsg({ type: 'err', text: "Phone number is not available for this booking." });
      return;
    }
    setPhone(data);
  }

  const sendRequest = () => {
    const raw = myQuote.trim();
    let quote = raw === '' ? null : Number(raw);
    if (booking.rate_type === 'quotes' && !(quote > 0)) {
      setMsg({ type: 'err', text: 'Enter your price quote for this booking.' });
      return Promise.resolve();
    }
    if (quote !== null && !(quote > 0)) {
      setMsg({ type: 'err', text: 'Enter a valid price.' });
      return Promise.resolve();
    }
    if (quote !== null && booking.rate_type !== 'quotes' && quote === Number(booking.driver_rate)) quote = null;
    return run(
      'request',
      () =>
        supabase.from('booking_requests').insert({
          booking_id: id,
          driver_id: me,
          vehicle_id: pickVehicle,
          message: reqMessage.trim() || null,
          quoted_rate: quote,
        }),
      "Your request was sent to the agent."
    );
  };
  const withdraw = (requestId) =>
    run('withdraw', () => supabase.from('booking_requests').delete().eq('id', requestId), "Request withdrawn.");
  const assign = (requestId) => {
    if (!window.confirm("Assign the booking to this driver?")) return Promise.resolve();
    return run(
      'assign',
      async () => {
        const res = await supabase.rpc('assign_booking', { p_request_id: requestId });
        if (!res.error) {
          await supabase.rpc('share_customer_details', { p_booking: id });
          await supabase.rpc('set_agreed_rate', { p_booking: id, p_request: requestId });
        }
        return res;
      },
      "Booking assigned. The customer details were sent to the driver in chat."
    );
  };
  // Agent cancel: payment hua ho to driver ko wapas (refund)
  const cancelAsAgent = () => {
    if (!window.confirm("Cancel this booking?")) return Promise.resolve();
    return run('status', () => supabase.rpc('cancel_booking_v2', { p_booking: id }), "Booking cancelled. If a payment was made, it will be refunded to the driver.");
  };
  // Driver cancel: commission wapas nahi milta, booking dobara open ho jati hai
  const cancelAsDriver = () => {
    if (!window.confirm("If you withdraw, your commission will not be refunded and the booking will open again. Are you sure?")) return Promise.resolve();
    return run('status', () => supabase.rpc('driver_cancel_booking', { p_booking: id }), "You have withdrawn from the booking. The booking is open again.");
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
      "Has the trip finished?",
      "Trip marked complete. The commission stays on hold until the driver confirms the drop.",
      "Trip completed. The commission will be eligible for release after 24 hours (if there is no dispute)."
    );
  const confirmDrop = () =>
    finishTrip('confirm_drop', "Has the customer been dropped?", '', "Drop confirmed. The commission will be eligible for release after 24 hours.");

  const setStatus = (status, okText, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return Promise.resolve();
    return run('status', () => supabase.rpc('set_booking_status', { p_booking: id, p_status: status }), okText);
  };

  return (
    <div className="space-y-4">
      <Link href={iAmAgent ? '/my-bookings' : '/bookings'} className="text-sm text-brand">← Bookings</Link>

      <div className="card">
        <div className="flex items-start justify-between gap-3">
          <div>
            {(booking.booking_no || booking.trip_type) && (
              <p className="text-xs font-semibold text-slate-500">
                {booking.edited_at ? "Edited · " : ''}
                {booking.booking_no ? `ID: TC${booking.booking_no}` : ''}
                {booking.booking_no && booking.trip_type ? ' · ' : ''}
                {booking.trip_type === 'round_trip' ? "Round Trip" : booking.trip_type ? "One Way" : ''}
              </p>
            )}
            <h1 className="text-2xl font-bold text-slate-800">
              {booking.from_city} {booking.trip_type === 'round_trip' ? '⇄' : '→'} {booking.to_city}
            </h1>
            <p className="text-sm text-slate-600">
              {typeName} · {formatDateTime(booking.pickup_time)}
              {booking.trip_days > 1 ? ` · ${booking.trip_days} days` : ''}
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
        {booking.pickup_address && <p className="mt-2 text-sm text-slate-600">Pickup:{" "}{booking.pickup_address}</p>}
        {booking.note && <p className="mt-1 text-sm text-slate-500">{booking.note}</p>}

        <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">
          {isQuotes(booking) ? (
            <>
              <div className="flex justify-between"><span className="text-slate-600">Driver rate</span><b className="text-amber-700">Best quotes invited</b></div>
              {booking.quote_budget && <div className="flex justify-between"><span className="text-slate-600">Agent budget</span><b>{formatMoney(booking.quote_budget)}</b></div>}
              <div className="flex justify-between"><span className="text-slate-600">Commission</span><b>{formatMoney(booking.commission)}</b></div>
            </>
          ) : (
            <>
              <div className="flex justify-between"><span className="text-slate-600">Driver rate{booking.agreed_rate !== null && booking.agreed_rate !== undefined ? ' (agreed)' : ''}</span><b>{formatMoney(effectiveRate(booking))}</b></div>
              <div className="flex justify-between"><span className="text-slate-600">Commission</span><b>{formatMoney(booking.commission)}</b></div>
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-base"><span className="font-semibold">Total</span><b className="text-brand">{formatMoney(effectiveRate(booking) + Number(booking.commission || 0))}</b></div>
            </>
          )}
        </div>
      </div>

      <RouteMapCard booking={booking} />

      {msg && (
        <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {msg.text}
        </p>
      )}

      {!iAmAgent && (
        <div className="card text-sm">
          <p className="text-slate-500">Agent</p>
          <p className="mt-1"><Person p={agent} fallback="Agent" /></p>
          <Link href={`/messages/${booking.agent_id}?booking=${booking.id}`} className="btn-ghost mt-3">
            Chat with the agent</Link>
        </div>
      )}

      {/* Driver ka hissa */}
      {!iAmAgent && booking.status === 'open' && !myRequest && (
        <div id="accept" className="card scroll-mt-20 space-y-3">
          <h2 className="font-semibold text-slate-800">Want to take this booking?</h2>
          {eligible.length === 0 ? (
            <p className="text-sm text-amber-800">
              You have no approved vehicle matching this booking ({typeName}
              {booking.required_features?.length ? " and other required features" : ''}).{' '}
              <Link href="/vehicles" className="font-semibold underline">My vehicles</Link>
            </p>
          ) : (
            <>
              {eligible.length > 1 && (
                <div>
                  <label className="label" htmlFor="pv">With which vehicle?</label>
                  <select id="pv" className="input" value={pickVehicle} onChange={(e) => setPickVehicle(e.target.value)}>
                    <option value="">Select...</option>
                    {eligible.map((v) => (
                      <option key={v.id} value={v.id}>{v.reg_number}{v.model_name ? ` - ${v.model_name}` : ''}</option>
                    ))}
                  </select>
                </div>
              )}
              {eligible.length === 1 && (
                <p className="text-sm text-slate-600">Vehicle:{" "}<b>{eligible[0].reg_number}</b></p>
              )}
              <div>
                <label className="label" htmlFor="myquote">{booking.rate_type === 'quotes' ? 'Your price quote (₹)' : 'Your price (₹, optional)'}</label>
                <input
                  id="myquote"
                  type="number"
                  min="1"
                  inputMode="numeric"
                  className="input"
                  value={myQuote}
                  onChange={(e) => setMyQuote(e.target.value)}
                  placeholder={booking.rate_type === 'quotes' ? 'e.g. 1500' : `Leave empty to accept ${formatMoney(booking.driver_rate)}`}
                />
                {booking.rate_type !== 'quotes' && <p className="mt-1 text-xs text-slate-500">You can offer a different price. The agent decides.</p>}
              </div>
              <input
                className="input"
                placeholder="Short message for the agent (optional)"
                value={reqMessage}
                onChange={(e) => setReqMessage(e.target.value)}
              />
              <p className="text-xs text-slate-500">
                Commission{" "}{formatMoney(booking.commission)} {" "}must be paid to the agent after assignment.</p>
              <button disabled={busy === 'request' || !pickVehicle} onClick={sendRequest} className="btn-primary w-full">
                {busy === 'request' ? "Sending..." : "I will take this booking"}
              </button>
            </>
          )}
        </div>
      )}

      {!iAmAgent && myRequest && booking.status === 'open' && (
        <div className="card text-sm">
          <p className="text-green-700">Your request has been sent. Please wait for the agent to assign.</p>
          <button onClick={() => withdraw(myRequest.id)} disabled={busy === 'withdraw'} className="btn-ghost mt-3">
            Withdraw request</button>
        </div>
      )}

      {!iAmAgent && !iAmAssignedDriver && myRequest && booking.status !== 'open' && (
        <div className="card text-sm text-slate-600">This booking was assigned to another driver or has closed.</div>
      )}

      {/* Agent ka hissa: requests */}
      {iAmAgent && booking.status === 'open' && (
        <div className="space-y-3">
          <h2 className="text-lg font-bold text-slate-800">
            Driver requests{" "}<span className="text-sm font-normal text-slate-400">({requests.length})</span>
          </h2>
          {requests.length === 0 && (
            <div className="card text-center text-sm text-slate-500">No driver has accepted yet.</div>
          )}
          {[...requests].sort((a, b) => (a.quoted_rate ?? Infinity) - (b.quoted_rate ?? Infinity)).map((r) => {
            const v = vehicles[r.vehicle_id];
            const quoted = requests.filter((x) => x.quoted_rate > 0).map((x) => Number(x.quoted_rate));
            const isBest = r.quoted_rate > 0 && quoted.length > 1 && Number(r.quoted_rate) === Math.min(...quoted);
            return (
              <div key={r.id} className="card text-sm">
                <p><Person p={drivers[r.driver_id]} fallback="Driver" /></p>
                {r.quoted_rate > 0 && (
                  <p className="mt-1">
                    Quote: <b>{formatMoney(r.quoted_rate)}</b>
                    {isBest && <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">Best price</span>}
                  </p>
                )}
                {v && (
                  <p className="mt-1 text-slate-600">
                    {typeName}{v.model_name ? ` · ${v.model_name}` : ''}
                    {v.features?.length > 0 && ` · ${v.features.map((k) => FEATURE_LABELS[k] || k).join(', ')}`}
                  </p>
                )}
                {r.message && <p className="mt-1 text-slate-500">“{r.message}”</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={`/messages/${r.driver_id}?booking=${booking.id}`} className="btn-ghost">Chat</Link>
                  <button onClick={() => assign(r.id)} disabled={busy === 'assign'} className="btn-primary">
                    {busy === 'assign' ? "Wait..." : "Assign"}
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
          <h2 className="font-semibold text-slate-800">Assigned driver and vehicle</h2>
          <p><Person p={assignedDriver} fallback="Driver" /></p>
          {assignedVehicle && (
            <p className="text-slate-600">
              Vehicle:{" "}<b>{assignedVehicle.reg_number}</b>{assignedVehicle.model_name ? ` · ${assignedVehicle.model_name}` : ''}
            </p>
          )}
          {priv && (priv.customer_name || priv.customer_phone) && (
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Customer</p>
              <p className="font-medium">{priv.customer_name || '—'}</p>
              {priv.customer_phone && <p className="text-slate-700">+{priv.customer_phone}</p>}
            </div>
          )}
          <Link
            href={`/messages/${iAmAgent ? booking.assigned_driver_id : booking.agent_id}?booking=${booking.id}`}
            className="btn-ghost"
          >
            Chat</Link>
          {iAmAgent || iAmAssignedDriver ? (
            <div className="flex flex-wrap gap-2 pt-1">
              {phone ? (
                <>
                  <a href={`tel:+${phone}`} className="btn-primary">Call +{phone}</a>
                  <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" className="btn-ghost">WhatsApp</a>
                </>
              ) : (
                <button onClick={showPhone} className="btn-ghost">Show contact number</button>
              )}
              <Link href={`/invoices/new?booking=${booking.id}`} className="btn-accent">Create invoice / bill</Link>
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
          You are near the drop location. If the customer has been dropped, press{" "}<b>Trip completed</b> {" "}.</div>
      )}

      {iAmAssignedDriver && booking.status === 'completed' && booking.payment_hold && (
        <div className="card space-y-2 bg-amber-50">
          <p className="text-sm text-amber-900">
            The agent marked the trip complete. Confirm if the customer was dropped. If not, raise a dispute from the Commission section below.</p>
          <button onClick={confirmDrop} disabled={busy === 'status'} className="btn-primary">
            Yes, the customer was dropped</button>
        </div>
      )}

      {(iAmAgent || iAmAssignedDriver) && booking.status === 'completed' && (booking.payment_hold || booking.release_after) && (
        <div className={`card space-y-1 text-sm ${booking.payment_hold ? 'bg-amber-50' : ''}`}>
          <h2 className="font-semibold text-slate-800">Commission release</h2>
          {booking.payment_hold ? (
            <p className="text-slate-700">
              Commission is on hold, waiting for the driver to confirm the drop{booking.hold_until ? ` (until ${formatDateTime(booking.hold_until)})` : ''}.
            </p>
          ) : (
            <p className="text-slate-700">
              {formatDateTime(booking.release_after)} {" "}the commission will be eligible for release, if there is no dispute by then.</p>
          )}
          {booking.drop_distance_km !== null && booking.drop_distance_km !== undefined && (
            <p className="text-xs text-slate-500">
              {booking.drop_verified
                ? "Drop location verified ✓"
                : `The driver's location was ~${Math.round(Number(booking.drop_distance_km))} km from the drop`}
            </p>
          )}
        </div>
      )}

      {/* Status buttons */}
      <div className="flex flex-wrap gap-2">
        {iAmAssignedDriver && booking.status === 'assigned' && (
          <button onClick={() => setStatus('started', "Trip started.")} disabled={busy === 'status'} className="btn-primary">
            Start trip</button>
        )}
        {(iAmAgent || iAmAssignedDriver) && booking.status === 'started' && (
          <button onClick={completeTrip} disabled={busy === 'status'} className="btn-primary">
            Trip completed</button>
        )}
        {iAmAgent && booking.status === 'open' && (
          <Link href={`/bookings/${id}/edit`} className="btn-dark">
            Edit booking</Link>
        )}
        {iAmAgent && ['open', 'assigned'].includes(booking.status) && (
          <button
            onClick={cancelAsAgent}
            disabled={busy === 'status'}
            className="btn-ghost text-red-600"
          >
            Cancel booking</button>
        )}
        {iAmAssignedDriver && booking.status === 'assigned' && (
          <button onClick={cancelAsDriver} disabled={busy === 'status'} className="btn-ghost text-red-600">
            Withdraw from booking
          </button>
        )}
      </div>
    </div>
  );
}
