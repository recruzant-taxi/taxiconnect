export const DOC_TYPES = {
  rc: { label: 'RC (Registration)', scope: 'vehicle', needsExpiry: false },
  insurance: { label: 'Insurance', scope: 'vehicle', needsExpiry: true },
  puc: { label: 'PUC (Pollution)', scope: 'vehicle', needsExpiry: true },
  permit: { label: 'Permit', scope: 'vehicle', needsExpiry: true },
  fitness: { label: 'Fitness', scope: 'vehicle', needsExpiry: true },
  driving_licence: { label: 'Driving Licence', scope: 'person', needsExpiry: true },
};

// Har gaadi ke liye zaroori documents
export const REQUIRED_VEHICLE_DOCS = ['rc', 'insurance', 'puc', 'permit'];
export const REQUIRED_PERSON_DOCS = ['driving_licence'];

export const WARN_DAYS = 30;

const DAY = 86400000;

// expiry: 'YYYY-MM-DD' ya null. Return { state: 'none' | 'ok' | 'soon' | 'expired', days }
export function docStatus(expiry) {
  if (!expiry) return { state: 'none', days: null };
  const end = new Date(`${expiry}T23:59:59`);
  const days = Math.ceil((end.getTime() - Date.now()) / DAY);
  if (days < 0) return { state: 'expired', days };
  if (days <= WARN_DAYS) return { state: 'soon', days };
  return { state: 'ok', days };
}

export const STATUS_STYLE = {
  ok: { text: 'Valid', cls: 'bg-green-100 text-green-800' },
  soon: { text: 'Jaldi khatam', cls: 'bg-amber-100 text-amber-800' },
  expired: { text: 'Khatam ho gaya', cls: 'bg-red-100 text-red-800' },
  none: { text: 'Date nahi', cls: 'bg-slate-100 text-slate-600' },
};
