'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatDateTime, formatMoney } from '@/lib/format';
import { imageToJpegBlob } from '@/lib/fileTools';
import { useT } from '@/lib/i18n/provider';

const UTR_RE = /^[A-Za-z0-9]{8,22}$/;

export default function CommissionPanel({ booking, me, agentName }) {
  const tx = useT();
  const isAgent = booking.agent_id === me;
  const isDriver = booking.assigned_driver_id === me;

  const [cp, setCp] = useState(undefined);
  const [account, setAccount] = useState(null);
  const [qrUrl, setQrUrl] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [dispute, setDispute] = useState(null);
  const [method, setMethod] = useState('upi');
  const [utr, setUtr] = useState('');
  const [shot, setShot] = useState(null);
  const [shotKey, setShotKey] = useState(0);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('commission_payments').select('*').eq('booking_id', booking.id).maybeSingle();
    setCp(data || null);
    if (!data) return;

    if (isDriver && data.payee_account_id && data.status !== 'paid') {
      const { data: acc } = await supabase.from('payout_accounts').select('*').eq('id', data.payee_account_id).maybeSingle();
      setAccount(acc || null);
      if (acc?.qr_image_url) {
        const { data: signed } = await supabase.storage.from('qr-codes').createSignedUrl(acc.qr_image_url, 600);
        setQrUrl(signed?.signedUrl || '');
      }
    }
    if (data.screenshot_url) {
      const { data: signed } = await supabase.storage.from('payment-proofs').createSignedUrl(data.screenshot_url, 600);
      setProofUrl(signed?.signedUrl || '');
    }
    if (data.status === 'disputed') {
      const { data: d } = await supabase
        .from('disputes')
        .select('reason, status, admin_decision, created_at')
        .eq('commission_payment_id', data.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      setDispute(d || null);
    }
  }, [booking.id, isDriver]);

  useEffect(() => {
    load();
  }, [load]);

  if (!cp) return null;

  const ref = booking.id.slice(0, 8).toUpperCase();
  const upiLink = account?.upi_id
    ? `upi://pay?pa=${encodeURIComponent(account.upi_id)}&pn=${encodeURIComponent(agentName || 'Agent')}&am=${Number(cp.amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Commission ${ref}`)}`
    : '';

  async function driverPaid() {
    setMsg(null);
    const u = utr.trim();
    if (method === 'upi' && !shot && !UTR_RE.test(u)) {
      return setMsg({ type: 'err', text: tx("Enter the UTR / reference number from your UPI app (8 to 22 letters or digits), or upload a screenshot.") });
    }
    if (method === 'upi' && u && !UTR_RE.test(u)) {
      return setMsg({ type: 'err', text: tx("UTR number looks wrong. Check it in your UPI app.") });
    }
    if (shot && !shot.type.startsWith('image/')) return setMsg({ type: 'err', text: tx("Screenshot must be an image.") });
    if (shot && shot.size > 8 * 1024 * 1024) return setMsg({ type: 'err', text: tx("Screenshot must be smaller than 8 MB.") });

    setBusy('driver');
    let shotPath = null;
    try {
      if (shot) {
        const blob = await imageToJpegBlob(shot, 1400, 0.8);
        shotPath = `${me}/${booking.id}-${Date.now()}.jpg`;
        const { error: upErr } = await supabase.storage.from('payment-proofs').upload(shotPath, blob, { contentType: 'image/jpeg' });
        if (upErr) throw upErr;
      }
      const { error } = await supabase
        .from('commission_payments')
        .update({
          payment_method: method,
          utr_number: method === 'upi' && u ? u.toUpperCase() : null,
          screenshot_url: shotPath,
          driver_confirmed_at: new Date().toISOString(),
        })
        .eq('id', cp.id);
      if (error) {
        if (shotPath) await supabase.storage.from('payment-proofs').remove([shotPath]);
        throw error;
      }
      setMsg({ type: 'ok', text: tx("Marked as paid. The agent will now confirm.") });
      setUtr('');
      setShot(null);
      setShotKey((k) => k + 1);
      await load();
    } catch (e) {
      const text = e.code === '23505' ? 'This UTR number was already used for another booking.' : e.message || 'Something went wrong.';
      setMsg({ type: 'err', text });
    }
    setBusy('');
  }

  async function agentReceived() {
    if (!window.confirm(tx("Confirm that you received {0} commission?", [formatMoney(cp.amount)]))) return;
    setBusy('agent');
    setMsg(null);
    try {
      const { error } = await supabase
        .from('commission_payments')
        .update({ agent_confirmed_at: new Date().toISOString() })
        .eq('id', cp.id);
      if (error) {
        setMsg({ type: 'err', text: error.message });
        return;
      }
      setMsg({ type: 'ok', text: tx("Confirmed.") });
      await load();
    } catch (error) {
      setMsg({ type: 'err', text: error?.message || tx("Network error. Please try again.") });
    } finally {
      setBusy('');
    }
  }

  async function raiseDispute() {
    if (reason.trim().length < 5) return setMsg({ type: 'err', text: tx("Please describe the problem (at least a few words).") });
    setBusy('dispute');
    setMsg(null);
    try {
      const { error } = await supabase.from('disputes').insert({
        booking_id: booking.id,
        commission_payment_id: cp.id,
        reason: reason.trim(),
      });
      if (error) {
        setMsg({ type: 'err', text: error.message });
        return;
      }
      setDisputeOpen(false);
      setReason('');
      setMsg({ type: 'ok', text: tx("Problem reported. Admin will review it.") });
      await load();
    } catch (error) {
      setMsg({ type: 'err', text: error?.message || tx("Network error. Please try again.") });
    } finally {
      setBusy('');
    }
  }

  const driverClaimed = Boolean(cp.driver_confirmed_at);
  const agentClaimed = Boolean(cp.agent_confirmed_at);

  return (
    <div className="card space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-800">{tx("Commission")}</h2>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            cp.status === 'paid' ? 'bg-green-100 text-green-800' : cp.status === 'disputed' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
          }`}
        >
          {cp.status === 'paid' ? tx("Paid") : cp.status === 'disputed' ? tx("Dispute") : tx("Pending")}
        </span>
      </div>
      <p className="text-2xl font-bold text-brand">{formatMoney(cp.amount)}</p>
      <p className="text-slate-500">
        {isDriver ? tx("You pay this commission to {0}.", [agentName || 'the agent']) : tx("The driver pays you this commission.")}
      </p>

      {cp.status === 'paid' && (
        <p className="rounded-lg bg-green-50 px-3 py-2 text-green-700">
          {tx("Both sides confirmed.")}{" "}{cp.utr_number ? tx("UTR {0}.", [cp.utr_number]) : ''}
        </p>
      )}

      {cp.status === 'disputed' && (
        <div className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
          <p className="font-semibold">{tx("A dispute is open. Admin will review and decide.")}</p>
          {dispute?.reason && <p className="mt-1">{tx("Reason:")}{" "}{dispute.reason}</p>}
        </div>
      )}

      {/* Driver ka hissa */}
      {isDriver && cp.status !== 'paid' && !driverClaimed && (
        <div className="space-y-3 rounded-xl bg-slate-50 p-3">
          <p className="font-medium text-slate-800">{tx("Pay to this verified account only")}</p>
          {account ? (
            <div className="space-y-2">
              {account.upi_id && (
                <p>{tx("UPI ID:")}{" "}<b>{account.upi_id}</b></p>
              )}
              {account.type === 'bank' && (
                <p>
                  {account.bank_holder_name} · {account.bank_ifsc} {" "}{tx("· A/c ****")}{account.bank_account_last4}
                  <span className="block text-xs text-slate-500">{tx("Ask the agent for the full account number in chat, and pay only to this holder name.")}</span>
                </p>
              )}
              {qrUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrUrl} alt={tx("Agent payment QR")} className="max-h-56 rounded-lg border border-slate-200" />
              )}
              {upiLink && (
                <a href={upiLink} className="btn-primary">{tx("Pay")}{" "}{formatMoney(cp.amount)} {" "}{tx("with UPI app")}</a>
              )}
            </div>
          ) : (
            <p className="text-amber-700">{tx("Payment account is not available. Chat with the agent.")}</p>
          )}
          <p className="text-xs text-slate-500">{tx("Do not pay to any other account shared in chat. Payments to other accounts are not valid here.")}</p>

          <div className="grid grid-cols-2 gap-2 rounded-xl bg-white p-1 text-sm font-semibold">
            {['upi', 'cash'].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`rounded-lg py-2 ${method === m ? 'bg-brand-light text-brand' : 'text-slate-500'}`}
              >
                {m === 'upi' ? tx("Paid by UPI") : tx("Paid in cash")}
              </button>
            ))}
          </div>

          {method === 'upi' && (
            <div className="space-y-2">
              <input className="input uppercase" placeholder={tx("UTR / reference number")} value={utr} onChange={(e) => setUtr(e.target.value)} maxLength={22} />
              <div>
                <span className="text-xs text-slate-500">{tx("Or upload payment screenshot")}</span>
                <input
                  key={shotKey}
                  type="file"
                  accept="image/*"
                  onChange={(e) => setShot(e.target.files?.[0] || null)}
                  className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-light file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand"
                />
              </div>
            </div>
          )}
          {method === 'cash' && (
            <p className="text-xs text-amber-700">{tx("Cash has no proof. If the agent denies receiving it, admin cannot verify. UPI is strongly recommended.")}</p>
          )}

          <button onClick={driverPaid} disabled={busy === 'driver'} className="btn-primary w-full">
            {busy === 'driver' ? tx("Saving...") : tx("I have paid")}
          </button>
        </div>
      )}

      {isDriver && cp.status === 'pending' && driverClaimed && !agentClaimed && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
          {tx("You marked this as paid on")}{" "}{formatDateTime(cp.driver_confirmed_at)}{tx(". Waiting for the agent to confirm. If the agent does not respond within 48 hours, it is sent to admin automatically.")}</p>
      )}

      {/* Agent ka hissa */}
      {isAgent && cp.status !== 'paid' && (
        <div className="space-y-3 rounded-xl bg-slate-50 p-3">
          {driverClaimed ? (
            <div className="space-y-1">
              <p className="font-medium text-slate-800">{tx("Driver says the commission is paid")}</p>
              <p>{tx("Method:")}{" "}<b>{cp.payment_method === 'cash' ? tx("Cash") : tx("UPI")}</b></p>
              {cp.utr_number && <p>{tx("UTR:")}{" "}<b>{cp.utr_number}</b></p>}
              {proofUrl && <a href={proofUrl} target="_blank" rel="noreferrer" className="font-semibold text-brand underline">{tx("View screenshot")}</a>}
              <p className="text-xs text-slate-500">{tx("Check your bank / UPI app before confirming.")}</p>
            </div>
          ) : (
            <p className="text-slate-600">{tx("Waiting for the driver to pay.")}</p>
          )}
          {!agentClaimed ? (
            <button onClick={agentReceived} disabled={busy === 'agent'} className="btn-primary w-full">
              {busy === 'agent' ? tx("Saving...") : tx("Payment received")}
            </button>
          ) : (
            <p className="text-green-700">{tx("You confirmed receiving the payment. Waiting for the driver to confirm too.")}</p>
          )}
        </div>
      )}

      {cp.status !== 'paid' && cp.status !== 'disputed' && (
        <div>
          {!disputeOpen ? (
            <button onClick={() => setDisputeOpen(true)} className="text-xs font-semibold text-red-600">{tx("Report a problem with this payment")}</button>
          ) : (
            <div className="space-y-2 rounded-xl border border-red-200 p-3">
              <textarea rows={3} className="input" placeholder={tx("Describe what went wrong")} value={reason} onChange={(e) => setReason(e.target.value)} />
              <div className="flex gap-2">
                <button onClick={raiseDispute} disabled={busy === 'dispute'} className="btn-primary">{tx("Send to admin")}</button>
                <button onClick={() => setDisputeOpen(false)} className="btn-ghost">{tx("Cancel")}</button>
              </div>
            </div>
          )}
        </div>
      )}

      {msg && (
        <p className={`rounded-lg px-3 py-2 ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{tx(msg.text)}</p>
      )}
    </div>
  );
}
