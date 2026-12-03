import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import { amountInWords, formatINR, stateByCode } from '@/lib/invoiceCalc';

const W = 595.28;
const H = 841.89;
const M = 36;
const CW = W - 2 * M;

const INK = rgb(0.1, 0.12, 0.16);
const GREY = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.8, 0.82, 0.86);
const BRAND = rgb(0.043, 0.227, 0.561);
const FILL = rgb(0.95, 0.96, 0.98);
const RED = rgb(0.75, 0.12, 0.12);
const GREEN = rgb(0.08, 0.5, 0.25);

// PDF ke standard fonts sirf Latin letters dikha sakte hain
function safe(s) {
  return String(s ?? '')
    .replace(/\u20B9/g, 'Rs.')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\r/g, '')
    .replace(/[^\n\x20-\x7E\u00A0-\u00FF]/g, '?');
}

function wrap(font, size, text, maxWidth) {
  const out = [];
  for (const para of safe(text).split('\n')) {
    if (!para.trim()) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of para.split(/\s+/)) {
      let w = word;
      // bahut lambe shabd ko tod do
      while (font.widthOfTextAtSize(w, size) > maxWidth) {
        let cut = w.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > maxWidth) cut -= 1;
        if (line) {
          out.push(line);
          line = '';
        }
        out.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      const test = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(test, size) <= maxWidth) line = test;
      else {
        if (line) out.push(line);
        line = w;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function makeCtx(doc, fonts) {
  const ctx = {
    doc,
    f: fonts,
    page: null,
    y: 0,
    cancelled: false,
    sigImg: null,
    newPage() {
      ctx.page = doc.addPage([W, H]);
      ctx.y = H - M;
      if (ctx.cancelled) {
        ctx.page.drawText('CANCELLED', {
          x: 110,
          y: 300,
          size: 90,
          font: fonts.bold,
          color: rgb(0.9, 0.55, 0.55),
          rotate: degrees(35),
          opacity: 0.35,
        });
      }
      return ctx.page;
    },
    text(str, x, y, o = {}) {
      const size = o.size || 9;
      const font = o.bold ? fonts.bold : fonts.reg;
      const s = safe(str);
      let px = x;
      if (o.align === 'right') px = x - font.widthOfTextAtSize(s, size);
      else if (o.align === 'center') px = x - font.widthOfTextAtSize(s, size) / 2;
      ctx.page.drawText(s, { x: px, y, size, font, color: o.color || INK });
    },
    para(str, x, y, maxWidth, o = {}) {
      const size = o.size || 9;
      const lh = o.lh || size + 3;
      const font = o.bold ? fonts.bold : fonts.reg;
      const lines = wrap(font, size, str, maxWidth);
      lines.forEach((ln, i) => ctx.text(ln, x, y - i * lh, o));
      return lines.length * lh;
    },
    hline(y, x1 = M, x2 = W - M, color = LINE, t = 0.7) {
      ctx.page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: t, color });
    },
    box(x, y, w, h, o = {}) {
      ctx.page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        borderColor: o.border === false ? undefined : LINE,
        borderWidth: o.border === false ? 0 : 0.7,
        color: o.fill,
      });
    },
  };
  return ctx;
}

function fmtDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}
function fmtDateTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

function partyLines(p, withState = true) {
  const lines = [];
  if (p.address) lines.push(p.address);
  const cityLine = [p.city, p.pincode].filter(Boolean).join(' - ');
  if (cityLine) lines.push(cityLine);
  if (withState && p.state_name) lines.push(`${p.state_name}${p.state_code ? ` (State code ${p.state_code})` : ''}`);
  if (p.gstin) lines.push(`GSTIN: ${p.gstin}`);
  if (p.pan) lines.push(`PAN: ${p.pan}`);
  const contact = [p.phone ? `Phone: ${p.phone}` : '', p.email ? `Email: ${p.email}` : ''].filter(Boolean).join('   ');
  if (contact) lines.push(contact);
  return lines;
}

function drawInvoicePages(ctx, inv) {
  const isTax = inv.doc_type === 'tax_invoice';
  const t = inv.totals || {};
  const seller = inv.seller || {};
  const buyer = inv.buyer || {};
  const trip = inv.trip || {};
  const items = inv.items || [];

  ctx.cancelled = inv.status === 'cancelled';
  ctx.newPage();

  // ---- Header
  ctx.text(isTax ? 'TAX INVOICE' : 'TRIP BILL', M, ctx.y - 16, { size: 20, bold: true, color: BRAND });
  ctx.text(`Invoice No: ${inv.invoice_no}`, W - M, ctx.y - 10, { size: 10, bold: true, align: 'right' });
  ctx.text(`Date: ${fmtDate(inv.invoice_date)}`, W - M, ctx.y - 24, { size: 10, align: 'right' });
  ctx.y -= 38;
  ctx.hline(ctx.y, M, W - M, BRAND, 1.4);
  ctx.y -= 14;

  // ---- Seller / Bill To
  const colW = (CW - 12) / 2;
  const sellerLines = partyLines(seller);
  const buyerLines = partyLines(
    { ...buyer, phone: buyer.phone, email: buyer.email },
    true
  );
  const measure = (name, lines) => {
    const nameLines = wrap(ctx.f.bold, 11, name || '', colW - 16).length;
    let h = 14 + nameLines * 14;
    lines.forEach((ln) => {
      h += wrap(ctx.f.reg, 9, ln, colW - 16).length * 12;
    });
    return h + 8;
  };
  const boxH = Math.max(measure(seller.business_name, sellerLines), measure(buyer.name, buyerLines), 80);
  const topY = ctx.y;

  [
    { x: M, label: 'FROM (SUPPLIER)', name: seller.business_name, lines: sellerLines },
    { x: M + colW + 12, label: 'BILL TO', name: buyer.name, lines: buyerLines },
  ].forEach((b) => {
    ctx.box(b.x, topY - boxH, colW, boxH);
    ctx.text(b.label, b.x + 8, topY - 12, { size: 7.5, bold: true, color: GREY });
    let y = topY - 26;
    y -= ctx.para(b.name || '-', b.x + 8, y, colW - 16, { size: 11, bold: true, lh: 14 });
    b.lines.forEach((ln) => {
      y -= ctx.para(ln, b.x + 8, y, colW - 16, { size: 9, lh: 12 });
    });
  });
  ctx.y = topY - boxH - 10;

  if (isTax && inv.totals?.pos_state_name) {
    ctx.text(
      `Place of Supply: ${t.pos_state_name} (${t.pos_state_code})`,
      M,
      ctx.y - 8,
      { size: 9, bold: true }
    );
    ctx.y -= 18;
  }

  // ---- Trip details
  const tripRows = [
    ['Trip type', trip.trip_type],
    ['Route', [trip.from, trip.to].filter(Boolean).join(' to ')],
    ['Start', fmtDateTime(trip.start_at)],
    ['End', fmtDateTime(trip.end_at)],
    ['Vehicle', [trip.vehicle_type, trip.vehicle_no].filter(Boolean).join(' - ')],
    ['Driver', trip.driver_name],
    ['Passenger / Guest', trip.passenger_name],
    ['Booking ref', trip.booking_ref],
    ['Opening km', trip.open_km !== '' && trip.open_km != null ? String(trip.open_km) : ''],
    ['Closing km', trip.close_km !== '' && trip.close_km != null ? String(trip.close_km) : ''],
    ['Total km', trip.total_km ? String(trip.total_km) : ''],
    ['Days', trip.days ? String(trip.days) : ''],
  ].filter((r) => r[1]);

  if (tripRows.length) {
    ctx.text('TRIP DETAILS', M, ctx.y - 8, { size: 8, bold: true, color: GREY });
    ctx.y -= 14;
    const cw2 = CW / 2;
    const rowsPerCol = Math.ceil(tripRows.length / 2);
    const startY = ctx.y;
    let maxUsed = 0;
    [0, 1].forEach((c) => {
      let y = startY;
      tripRows.slice(c * rowsPerCol, (c + 1) * rowsPerCol).forEach(([k, v]) => {
        ctx.text(k, M + c * cw2, y - 8, { size: 8.5, color: GREY });
        const h = ctx.para(v, M + c * cw2 + 80, y - 8, cw2 - 90, { size: 9, bold: true, lh: 11 });
        y -= Math.max(h, 12) + 2;
      });
      maxUsed = Math.max(maxUsed, startY - y);
    });
    ctx.y = startY - maxUsed - 6;
  }

  // ---- Items table
  const cols = isTax
    ? { no: M, desc: M + 22, sac: M + 255, qty: M + 318, rate: M + 400, amt: W - M }
    : { no: M, desc: M + 22, qty: M + 340, rate: M + 420, amt: W - M };

  const drawTableHeader = () => {
    ctx.box(M, ctx.y - 18, CW, 18, { fill: FILL });
    const yy = ctx.y - 12.5;
    ctx.text('#', cols.no + 5, yy, { size: 8.5, bold: true });
    ctx.text('Description', cols.desc, yy, { size: 8.5, bold: true });
    if (isTax) ctx.text('SAC', cols.sac, yy, { size: 8.5, bold: true });
    ctx.text('Qty', cols.qty + 30, yy, { size: 8.5, bold: true, align: 'right' });
    ctx.text('Rate (Rs.)', cols.rate + 10, yy, { size: 8.5, bold: true, align: 'right' });
    ctx.text('Amount (Rs.)', cols.amt - 6, yy, { size: 8.5, bold: true, align: 'right' });
    ctx.y -= 18;
  };
  drawTableHeader();

  const descW = (isTax ? cols.sac : cols.qty) - cols.desc - 10;
  items.forEach((it, i) => {
    const descLines = wrap(ctx.f.reg, 9, it.desc || '', descW);
    const nonTaxable = isTax && it.taxable === false;
    const rowH = Math.max(descLines.length * 11 + 8 + (nonTaxable ? 10 : 0), 20);
    if (ctx.y - rowH < M + 150) {
      ctx.newPage();
      ctx.text(`Invoice No: ${inv.invoice_no} (continued)`, M, ctx.y - 10, { size: 9, bold: true, color: GREY });
      ctx.y -= 22;
      drawTableHeader();
    }
    const top = ctx.y;
    ctx.text(String(i + 1), cols.no + 5, top - 13, { size: 9 });
    descLines.forEach((ln, k) => ctx.text(ln, cols.desc, top - 13 - k * 11, { size: 9 }));
    if (isTax) ctx.text(it.sac || '', cols.sac, top - 13, { size: 9 });
    ctx.text(String(it.qty), cols.qty + 30, top - 13, { size: 9, align: 'right' });
    ctx.text(formatINR(it.rate), cols.rate + 10, top - 13, { size: 9, align: 'right' });
    ctx.text(formatINR(it.amount), cols.amt - 6, top - 13, { size: 9, align: 'right' });
    if (nonTaxable) {
      ctx.text('(non-taxable item - GST not charged)', cols.desc, top - 13 - descLines.length * 11, { size: 7, color: GREY });
    }
    ctx.y -= rowH;
    ctx.hline(ctx.y);
  });

  // ---- Totals
  if (ctx.y < M + 190) {
    ctx.newPage();
    ctx.text(`Invoice No: ${inv.invoice_no} (continued)`, M, ctx.y - 10, { size: 9, bold: true, color: GREY });
    ctx.y -= 24;
  }
  ctx.y -= 8;
  const tx = W - M - 230;
  const trow = (label, value, o = {}) => {
    ctx.text(label, tx, ctx.y - 9, { size: o.size || 9, bold: o.bold });
    ctx.text(value, W - M - 6, ctx.y - 9, { size: o.size || 9, bold: o.bold, align: 'right' });
    ctx.y -= o.gap || 15;
  };
  const totalsTop = ctx.y;
  if (isTax) {
    trow('Taxable value', formatINR(t.taxable_value));
    if (Number(t.non_taxable_value)) trow('Non-taxable amount', formatINR(t.non_taxable_value));
    if (t.tax_type === 'CGST_SGST') {
      trow(`CGST @ ${t.gst_rate / 2}%`, formatINR(t.cgst));
      trow(`SGST @ ${t.gst_rate / 2}%`, formatINR(t.sgst));
    } else if (t.tax_type === 'IGST') {
      trow(`IGST @ ${t.gst_rate}%`, formatINR(t.igst));
    } else {
      trow('GST', 'Nil');
    }
  } else {
    trow('Sub total', formatINR(t.subtotal));
  }
  if (Number(t.round_off)) trow('Round off', formatINR(t.round_off));
  ctx.box(tx - 6, ctx.y - 20, 230 + 6, 22, { fill: FILL });
  ctx.text('TOTAL (Rs.)', tx, ctx.y - 13, { size: 10.5, bold: true, color: BRAND });
  ctx.text(formatINR(inv.grand_total), W - M - 6, ctx.y - 13, { size: 11, bold: true, color: BRAND, align: 'right' });
  ctx.y -= 30;

  const paid = Number(inv.amount_paid || 0);
  const balance = Math.max(Number(inv.grand_total) - paid, 0);
  if (paid > 0) {
    trow('Amount received', formatINR(paid), { size: 9 });
    trow('Balance due', formatINR(balance), { bold: true });
  }
  const totalsBottom = ctx.y;

  // Left side: amount in words + payment status
  let ly = totalsTop;
  ctx.text('Amount in words', M, ly - 9, { size: 8, color: GREY });
  ly -= 14;
  ly -= ctx.para(amountInWords(inv.grand_total), M, ly - 7, tx - M - 20, { size: 9, bold: true, lh: 12 });
  const statusText = inv.status === 'cancelled' ? 'CANCELLED' : balance <= 0 ? 'PAID' : paid > 0 ? 'PART PAID' : 'PAYMENT DUE';
  ctx.text(statusText, M, ly - 14, {
    size: 11,
    bold: true,
    color: inv.status === 'cancelled' ? RED : balance <= 0 ? GREEN : RED,
  });
  ctx.y = Math.min(totalsBottom, ly - 24) - 8;

  // ---- Bank details / Terms / Signature
  const bottomBlocks = [];
  if (seller.bank_details) bottomBlocks.push(['Payment details', seller.bank_details]);
  if (seller.terms) bottomBlocks.push(['Terms & conditions', seller.terms]);

  if (bottomBlocks.length) {
    const needed = 50 + bottomBlocks.reduce((s, b) => s + wrap(ctx.f.reg, 8.5, b[1], CW - 190).length * 11 + 18, 0);
    if (ctx.y - needed < M + 20) {
      ctx.newPage();
      ctx.y -= 6;
    }
    const startY = ctx.y;
    let y = startY;
    bottomBlocks.forEach(([label, body]) => {
      ctx.text(label.toUpperCase(), M, y - 8, { size: 7.5, bold: true, color: GREY });
      y -= 14;
      y -= ctx.para(body, M, y - 6, CW - 190, { size: 8.5, lh: 11 }) + 6;
    });
    ctx.y = Math.min(y, startY - 60);
  }

  // Signature
  if (ctx.y < M + 70) ctx.newPage();
  const sy = Math.max(ctx.y - 10, M + 52);
  ctx.text(`For ${seller.business_name || ''}`, W - M, sy, { size: 9, bold: true, align: 'right' });
  if (ctx.sigImg) {
    const maxSigW = 150;
    const maxSigH = 34;
    const k = Math.min(maxSigW / ctx.sigImg.width, maxSigH / ctx.sigImg.height, 1);
    const sw = ctx.sigImg.width * k;
    const sh = ctx.sigImg.height * k;
    ctx.page.drawImage(ctx.sigImg, { x: W - M - sw - 8, y: sy - 38, width: sw, height: sh });
  }
  ctx.hline(sy - 40, W - M - 170, W - M, INK, 0.7);
  ctx.text(seller.signatory_name ? seller.signatory_name : 'Authorised Signatory', W - M, sy - 52, {
    size: 8.5,
    align: 'right',
    color: GREY,
  });
  if (seller.signatory_name) {
    ctx.text('Authorised Signatory', W - M, sy - 63, { size: 8, align: 'right', color: GREY });
  }

  // Footer on every page of the invoice (sirf aakhri page par)
  ctx.text(
    'This is a computer generated document. Generated with TaxiConnect India.',
    W / 2,
    M - 14,
    { size: 7.5, align: 'center', color: GREY }
  );
}

function drawDutySlip(ctx, inv) {
  const trip = inv.trip || {};
  const seller = inv.seller || {};
  ctx.cancelled = false;
  ctx.newPage();

  ctx.text('DUTY SLIP / TRIP SHEET', M, ctx.y - 16, { size: 18, bold: true, color: BRAND });
  ctx.text(`Ref: ${inv.invoice_no}`, W - M, ctx.y - 10, { size: 10, bold: true, align: 'right' });
  ctx.text(`Date: ${fmtDate(inv.invoice_date)}`, W - M, ctx.y - 24, { size: 10, align: 'right' });
  ctx.y -= 38;
  ctx.hline(ctx.y, M, W - M, BRAND, 1.4);
  ctx.y -= 10;
  ctx.text(seller.business_name || '', M, ctx.y - 10, { size: 11, bold: true });
  ctx.y -= 24;

  const half = (CW - 12) / 2;
  const field = (label, value, x, y, w, h = 34) => {
    ctx.box(x, y - h, w, h);
    ctx.text(label.toUpperCase(), x + 6, y - 10, { size: 7, bold: true, color: GREY });
    if (value) ctx.para(value, x + 6, y - 24, w - 12, { size: 10, bold: true, lh: 12 });
  };
  const row = (a, b, h = 34) => {
    field(a[0], a[1], M, ctx.y, half, h);
    if (b) field(b[0], b[1], M + half + 12, ctx.y, half, h);
    ctx.y -= h + 8;
  };

  row(['Guest / Passenger', trip.passenger_name || inv.buyer?.name], ['Trip type', trip.trip_type]);
  row(['Vehicle type', trip.vehicle_type], ['Vehicle number', trip.vehicle_no]);
  row(['Driver name', trip.driver_name], ['Booking reference', trip.booking_ref]);
  row(['Pickup point', trip.from], ['Drop point', trip.to]);
  row(['Start date and time', fmtDateTime(trip.start_at)], ['End date and time', fmtDateTime(trip.end_at)]);
  row(
    ['Opening km', trip.open_km !== '' && trip.open_km != null ? String(trip.open_km) : ''],
    ['Closing km', trip.close_km !== '' && trip.close_km != null ? String(trip.close_km) : '']
  );
  row(['Total km', trip.total_km ? String(trip.total_km) : ''], ['Number of days', trip.days ? String(trip.days) : '']);

  // Extra charges (haath se bharne ke liye)
  ctx.text('EXTRA CHARGES (to be filled at trip end)', M, ctx.y - 8, { size: 8, bold: true, color: GREY });
  ctx.y -= 14;
  const third = (CW - 16) / 3;
  ['Toll (Rs.)', 'Parking (Rs.)', 'Other (Rs.)'].forEach((l, i) => field(l, '', M + i * (third + 8), ctx.y, third, 32));
  ctx.y -= 42;

  ctx.text('REMARKS', M, ctx.y - 8, { size: 8, bold: true, color: GREY });
  ctx.y -= 12;
  for (let i = 0; i < 3; i += 1) {
    ctx.hline(ctx.y - 14 - i * 20, M, W - M);
  }
  ctx.y -= 70;

  // Signatures
  const sigY = Math.max(ctx.y - 30, M + 60);
  ctx.hline(sigY, M, M + 200, INK);
  ctx.text('Guest signature', M, sigY - 12, { size: 8.5, color: GREY });
  ctx.hline(sigY, W - M - 200, W - M, INK);
  ctx.text('Driver signature', W - M - 200, sigY - 12, { size: 8.5, color: GREY });

  ctx.text('This is a computer generated duty slip. Generated with TaxiConnect India.', W / 2, M - 14, {
    size: 7.5,
    align: 'center',
    color: GREY,
  });
}

async function addAttachment(ctx, doc, att, index, invNo) {
  const label = `Annexure ${index}: ${att.label || 'Document'}`;

  if (att.kind === 'pdf') {
    const src = await PDFDocument.load(att.bytes, { ignoreEncryption: true });
    const pages = await doc.copyPages(src, src.getPageIndices());
    pages.forEach((p, i) => {
      doc.addPage(p);
      const { height } = p.getSize();
      p.drawText(safe(`${label}${pages.length > 1 ? ` (page ${i + 1}/${pages.length})` : ''}  |  ${invNo}`), {
        x: 12,
        y: height - 12,
        size: 7.5,
        font: ctx.f.bold,
        color: rgb(0.35, 0.35, 0.4),
      });
    });
    return;
  }

  const img = await doc.embedJpg(att.bytes);
  ctx.cancelled = false;
  ctx.newPage();
  ctx.text(label, M, ctx.y - 12, { size: 13, bold: true, color: BRAND });
  ctx.text(`Invoice ${invNo}`, W - M, ctx.y - 12, { size: 9, align: 'right', color: GREY });
  ctx.y -= 26;
  ctx.hline(ctx.y, M, W - M, BRAND, 1);
  ctx.y -= 12;

  const maxW = CW;
  const maxH = ctx.y - M - 10;
  const scale = Math.min(maxW / img.width, maxH / img.height, 1.6);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.page.drawImage(img, { x: M + (maxW - w) / 2, y: ctx.y - h, width: w, height: h });
}

// invoice: DB row jaisa object; attachments: [{ label, kind: 'image'|'pdf', bytes }]
export async function generateMergedPdf({ invoice, includeDutySlip = false, attachments = [] }) {
  const doc = await PDFDocument.create();
  doc.setTitle(`${invoice.doc_type === 'tax_invoice' ? 'Tax Invoice' : 'Trip Bill'} ${invoice.invoice_no}`);
  doc.setProducer('TaxiConnect India');
  const fonts = {
    reg: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  const ctx = makeCtx(doc, fonts);

  // Signature image (agar hai) pehle hi embed kar lo
  const sig = invoice.seller && invoice.seller.signature;
  if (typeof sig === 'string' && sig.startsWith('data:image/png;base64,')) {
    try {
      const bin = atob(sig.slice('data:image/png;base64,'.length));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      ctx.sigImg = await doc.embedPng(bytes);
    } catch {
      ctx.sigImg = null; // kharab image ho to bina signature ke PDF bana do
    }
  }

  drawInvoicePages(ctx, invoice);
  if (includeDutySlip) drawDutySlip(ctx, invoice);
  for (let i = 0; i < attachments.length; i += 1) {
    await addAttachment(ctx, doc, attachments[i], i + 1, invoice.invoice_no);
  }
  return doc.save();
}

export function pdfFileName(invoice) {
  const base = `${invoice.doc_type === 'tax_invoice' ? 'Tax-Invoice' : 'Trip-Bill'}-${invoice.invoice_no}`;
  return `${base.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;
}

export { stateByCode };
