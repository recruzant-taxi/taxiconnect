'use client';

import { useEffect, useRef, useState } from 'react';
import { drawnSignatureToPng, photoSignatureToPng } from '@/lib/signature';
import { useT } from '@/lib/i18n/provider';

const MAX_LEN = 110000; // database ki limit se thoda kam

export default function SignaturePad({ value, onChange }) {
  const tx = useT();
  const [mode, setMode] = useState('idle'); // 'idle' | 'draw'
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const hasInk = useRef(false);
  const last = useRef({ x: 0, y: 0 });

  // Draw mode khulte hi canvas saaf karo
  useEffect(() => {
    if (mode !== 'draw') return;
    const c = canvasRef.current;
    if (!c) return;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    hasInk.current = false;
  }, [mode]);

  function pos(e) {
    const c = canvasRef.current;
    const r = c.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * c.width,
      y: ((e.clientY - r.top) / r.height) * c.height,
    };
  }

  function down(e) {
    e.preventDefault();
    const c = canvasRef.current;
    c.setPointerCapture?.(e.pointerId);
    drawing.current = true;
    last.current = pos(e);
    // chhota sa bindu bhi dikhe
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(last.current.x, last.current.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    hasInk.current = true;
  }

  function move(e) {
    if (!drawing.current) return;
    e.preventDefault();
    const c = canvasRef.current;
    const ctx = c.getContext('2d');
    const p = pos(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    hasInk.current = true;
  }

  function up() {
    drawing.current = false;
  }

  function clear() {
    const c = canvasRef.current;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    hasInk.current = false;
  }

  function useDrawn() {
    setMsg(null);
    if (!hasInk.current) return setMsg(tx("Please draw your signature first."));
    const png = drawnSignatureToPng(canvasRef.current);
    if (!png) return setMsg(tx("Please draw your signature first."));
    if (png.length > MAX_LEN) return setMsg(tx("Signature is too detailed. Please draw it a bit simpler."));
    onChange(png);
    setMode('idle');
  }

  async function onFile(file) {
    if (!file) return;
    setMsg(null);
    if (!file.type.startsWith('image/')) return setMsg(tx("Please choose an image file."));
    setBusy(true);
    try {
      const png = await photoSignatureToPng(file);
      if (!png) throw new Error(tx("No signature found in this photo. Use a dark pen on plain white paper."));
      if (png.length > MAX_LEN) throw new Error(tx("Image is too detailed. Try a cleaner photo."));
      onChange(png);
    } catch (e) {
      setMsg(e.message || tx("Could not read this image."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <span className="label">{tx("Digital signature (printed on invoices)")}</span>

      {value ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt={tx("Your signature")} className="max-h-16 max-w-[220px] object-contain" />
          <button type="button" onClick={() => onChange('')} className="text-xs font-semibold text-red-600">{tx("Remove")}</button>
        </div>
      ) : (
        <p className="text-xs text-slate-500">{tx("No signature added yet. Invoices will have a blank line for signing.")}</p>
      )}

      {mode === 'draw' ? (
        <div className="space-y-2 rounded-xl border border-slate-200 p-3">
          <p className="text-xs text-slate-500">{tx("Sign inside the box with your finger or mouse.")}</p>
          <canvas
            ref={canvasRef}
            width={960}
            height={320}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerLeave={up}
            onPointerCancel={up}
            className="h-40 w-full rounded-lg border border-dashed border-slate-300 bg-white"
            style={{ touchAction: 'none' }}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={useDrawn} className="btn-primary">{tx("Use this signature")}</button>
            <button type="button" onClick={clear} className="btn-ghost">{tx("Clear")}</button>
            <button type="button" onClick={() => setMode('idle')} className="btn-ghost">{tx("Cancel")}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setMsg(null); setMode('draw'); }} className="btn-ghost">{tx("Draw signature")}</button>
          <label className={`btn-ghost cursor-pointer ${busy ? 'opacity-60' : ''}`}>
            {busy ? tx("Processing...") : tx("Upload signature photo")}
            <input type="file" accept="image/*" className="hidden" disabled={busy} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>
      )}

      <p className="text-xs text-slate-500">
        {tx("Tip: for a photo, sign with a dark pen on plain white paper. The white background is removed automatically. Remember to press \"Save business profile\" after adding your signature.")}</p>
      {msg && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p>}
    </div>
  );
}
