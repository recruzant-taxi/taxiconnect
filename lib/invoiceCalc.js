// GST state codes (GSTIN ke pehle 2 digit)
export const INDIAN_STATES = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];

export const stateByCode = (code) => INDIAN_STATES.find((s) => s.code === code);

export const TRIP_TYPES = [
  'Outstation - One way',
  'Outstation - Round trip',
  'Local - Hourly package',
  'Airport transfer',
  'Other',
];

export const SAC_OPTIONS = [
  { code: '996601', label: '996601 - Rental of passenger vehicle with operator (rent-a-cab)' },
  { code: '996412', label: '996412 - Taxi services (cab / radio taxi)' },
];

export const GST_RATES = [5, 18, 0];

// Taxi business ke common charges (quick-add buttons)
export const QUICK_ITEMS = [
  { desc: 'Base fare / Package charges' },
  { desc: 'Extra km charges' },
  { desc: 'Driver allowance' },
  { desc: 'Night halt / Night charges' },
  { desc: 'Waiting charges' },
  { desc: 'Toll tax' },
  { desc: 'Parking charges' },
  { desc: 'State / Inter-state permit tax' },
  { desc: 'Discount', negative: true },
];

export const ATTACHMENT_LABELS = [
  'Toll receipt',
  'Parking receipt',
  'Permit / Tax receipt',
  'Signed duty slip',
  'Fuel / CNG receipt',
  'Other document',
];

export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;

// PDF me sirf English (Latin) letters chalte hain
export function isLatinText(value) {
  return /^[\n\x20-\x7E\u00A0-\u00FF]*$/.test(value || '');
}

const toPaise = (x) => Math.round((Number(x) || 0) * 100);
const fromPaise = (p) => p / 100;

export function lineAmount(qty, rate) {
  return fromPaise(Math.round((Number(qty) || 0) * toPaise(rate)));
}

// items: [{ amount, taxable }]
export function computeTotals({ docType, items, gstRate, sellerStateCode, posStateCode }) {
  let taxableP = 0;
  let nonTaxableP = 0;
  for (const it of items) {
    const p = toPaise(it.amount);
    if (docType === 'tax_invoice' && it.taxable === false) nonTaxableP += p;
    else taxableP += p;
  }

  const rate = docType === 'tax_invoice' ? Number(gstRate) || 0 : 0;
  let cgstP = 0;
  let sgstP = 0;
  let igstP = 0;
  let taxType = 'NONE';

  if (docType === 'tax_invoice' && rate > 0) {
    if (sellerStateCode && posStateCode && sellerStateCode !== posStateCode) {
      taxType = 'IGST';
      igstP = Math.round((taxableP * rate) / 100);
    } else {
      taxType = 'CGST_SGST';
      cgstP = Math.round((taxableP * rate) / 200);
      sgstP = Math.round((taxableP * rate) / 200);
    }
  }

  const subtotalP = taxableP + nonTaxableP;
  const taxTotalP = cgstP + sgstP + igstP;
  const unroundedP = subtotalP + taxTotalP;
  const totalP = Math.round(unroundedP / 100) * 100;

  return {
    gst_rate: rate,
    tax_type: taxType,
    taxable_value: fromPaise(taxableP),
    non_taxable_value: fromPaise(nonTaxableP),
    subtotal: fromPaise(subtotalP),
    cgst: fromPaise(cgstP),
    sgst: fromPaise(sgstP),
    igst: fromPaise(igstP),
    tax_total: fromPaise(taxTotalP),
    round_off: fromPaise(totalP - unroundedP),
    grand_total: fromPaise(totalP),
  };
}

export function formatINR(value) {
  return Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven',
  'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function below100(n) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}
function below1000(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return `${h ? `${ONES[h]} Hundred` : ''}${h && r ? ' ' : ''}${r ? below100(r) : ''}`;
}

// Indian system: Crore, Lakh, Thousand
export function amountInWords(amount) {
  const totalPaise = Math.round(Math.abs(Number(amount) || 0) * 100);
  let rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  if (rupees === 0 && paise === 0) return 'Rupees Zero Only';

  const parts = [];
  const crore = Math.floor(rupees / 10000000);
  rupees %= 10000000;
  const lakh = Math.floor(rupees / 100000);
  rupees %= 100000;
  const thousand = Math.floor(rupees / 1000);
  rupees %= 1000;

  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (rupees) parts.push(below1000(rupees));

  let words = parts.length ? `Rupees ${parts.join(' ')}` : 'Rupees Zero';
  if (paise) words += ` and ${below100(paise)} Paise`;
  return `${words} Only`;
}

export function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
