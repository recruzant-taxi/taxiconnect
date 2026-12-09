export const ROLE_LABELS = {
  driver: 'Driver',
  agent: 'Travel Agent / Agency',
  owner: 'Vehicle Owner',
  operator: 'Taxi Operator',
  admin: 'Admin',
};

export const ROLE_HINTS = {
  driver: 'I have my own vehicle and want bookings',
  agent: "I have a customer's booking",
  owner: "I have vehicles",
  operator: "I run a taxi business",
};

export const SIGNUP_ROLES = ['driver', 'agent', 'owner', 'operator'];

// Gaadi add karne aur khali gaadi post karne wale roles
export const VEHICLE_ROLES = ['driver', 'owner', 'operator'];

export const KYC_LABELS = {
  pending: { text: "Verification pending", cls: 'bg-amber-100 text-amber-800' },
  approved: { text: 'Verified', cls: 'bg-green-100 text-green-800' },
  rejected: { text: "Rejected", cls: 'bg-red-100 text-red-800' },
};

export const VEHICLE_STATUS = {
  pending: { text: "Approval pending", cls: 'bg-amber-100 text-amber-800' },
  approved: { text: 'Approved', cls: 'bg-green-100 text-green-800' },
  blocked: { text: 'Block', cls: 'bg-red-100 text-red-800' },
};

export const FEATURE_OPTIONS = [
  { key: 'ac', label: 'AC' },
  { key: 'petrol', label: 'Petrol' },
  { key: 'diesel', label: 'Diesel' },
  { key: 'cng', label: 'CNG' },
  { key: 'carrier', label: "Carrier (for luggage)" },
  { key: 'music', label: 'Music system' },
];

export const FEATURE_LABELS = Object.fromEntries(FEATURE_OPTIONS.map((f) => [f.key, f.label]));

// UK07AB1234 jaisa normal number ya 22BH1234AA jaisa BH series
export function isValidRegNumber(value) {
  const v = (value || '').toUpperCase().replace(/[\s-]/g, '');
  return /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(v) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(v);
}

export function friendlyAuthError(message) {
  const m = (message || '').toLowerCase();
  if (m.includes('invalid login credentials')) return "Incorrect email or password.";
  if (m.includes('already registered') || m.includes('already been registered'))
    return "This email is already registered. Please log in.";
  if (m.includes('email not confirmed'))
    return "Please confirm your email first (check inbox or spam).";
  if (m.includes('rate limit') || m.includes('too many'))
    return "Too many attempts. Please try again after some time.";
  if (m.includes('password')) return "Keep the password at least 8 characters.";
  if (m.includes('valid email') || m.includes('invalid email'))
    return "Enter a valid email.";
  return message || 'Something went wrong. Please try again.';
}

export function docTypesFor(role) {
  const docs = [
    { key: 'id-proof', label: 'ID proof (Aadhaar / PAN / Voter ID)', required: true },
    { key: 'selfie', label: "Your selfie photo", required: true },
  ];
  if (role === 'driver') {
    docs.push({ key: 'driving-licence', label: 'Driving licence', required: true });
  }
  if (role === 'agent' || role === 'operator') {
    docs.push({
      key: 'business-proof',
      label: 'Business proof (visiting card / GST / office photo)',
      required: false,
    });
  }
  return docs;
}

export const BOOKING_STATUS = {
  open: { text: 'Open', cls: 'bg-blue-100 text-blue-800' },
  assigned: { text: "Assigned", cls: 'bg-green-100 text-green-800' },
  started: { text: "Trip in progress", cls: 'bg-purple-100 text-purple-800' },
  completed: { text: "Completed", cls: 'bg-slate-200 text-slate-700' },
  cancelled: { text: 'Cancelled', cls: 'bg-red-100 text-red-800' },
};

// Booking post karne wale roles
export const BOOKING_ROLES = ['agent', 'operator'];

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
