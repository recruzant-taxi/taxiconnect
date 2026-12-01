export const ROLE_LABELS = {
  driver: 'Driver',
  agent: 'Travel Agent / Agency',
  owner: 'Vehicle Owner',
  operator: 'Taxi Operator',
  admin: 'Admin',
};

export const ROLE_HINTS = {
  driver: 'Meri apni gaadi hai, booking chahiye',
  agent: 'Mere paas customer ki booking hai',
  owner: 'Meri gaadiyan hain',
  operator: 'Main taxi business chalata hoon',
};

export const SIGNUP_ROLES = ['driver', 'agent', 'owner', 'operator'];

export const KYC_LABELS = {
  pending: { text: 'Verification baaki', cls: 'bg-amber-100 text-amber-800' },
  approved: { text: 'Verified', cls: 'bg-green-100 text-green-800' },
  rejected: { text: 'Reject hua', cls: 'bg-red-100 text-red-800' },
};

export function friendlyAuthError(message) {
  const m = (message || '').toLowerCase();
  if (m.includes('invalid login credentials')) return 'Email ya password galat hai.';
  if (m.includes('already registered') || m.includes('already been registered'))
    return 'Yeh email pehle se registered hai. Login karein.';
  if (m.includes('email not confirmed'))
    return 'Pehle apni email confirm karein (inbox ya spam dekhein).';
  if (m.includes('rate limit') || m.includes('too many'))
    return 'Bahut zyada koshish ho gayi. Thodi der baad dobara try karein.';
  if (m.includes('password')) return 'Password kam se kam 8 akshar ka rakhein.';
  if (m.includes('valid email') || m.includes('invalid email'))
    return 'Sahi email likhein.';
  return message || 'Kuch gadbad ho gayi. Dobara koshish karein.';
}

export function docTypesFor(role) {
  const docs = [
    { key: 'id-proof', label: 'ID proof (Aadhaar / PAN / Voter ID)', required: true },
    { key: 'selfie', label: 'Apni selfie photo', required: true },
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
