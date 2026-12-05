import { supabase } from '@/lib/supabase';
import { DOC_TYPES, docStatus } from '@/lib/docs';

const DAY = 86400000;

// Documents aur subscription ke renewal reminders notifications me daalta hai.
// dedupe_key ki wajah se ek hi reminder dobara nahi banta.
export async function syncReminders(userId) {
  const rows = [];

  const { data: docs } = await supabase
    .from('documents')
    .select('id, doc_type, expiry_date')
    .eq('owner_id', userId)
    .not('expiry_date', 'is', null);

  (docs || []).forEach((d) => {
    const st = docStatus(d.expiry_date);
    const label = DOC_TYPES[d.doc_type]?.label || d.doc_type;
    if (st.state === 'expired') {
      rows.push({
        kind: 'doc_expiry',
        title: `${label} khatam ho gaya`,
        body: 'Isko turant renew karwayein.',
        link: '/documents',
        dedupe_key: `doc:${d.id}:${d.expiry_date}:expired`,
      });
    } else if (st.state === 'soon') {
      rows.push({
        kind: 'doc_expiry',
        title: `${label} ${st.days} din me khatam hoga`,
        body: 'Isko renew karwa lein.',
        link: '/documents',
        dedupe_key: `doc:${d.id}:${d.expiry_date}:soon`,
      });
    }
  });

  const { data: sub } = await supabase
    .from('subscriptions')
    .select('status, trial_end, current_period_end')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (sub) {
    const end = sub.status === 'trial' ? sub.trial_end : sub.current_period_end;
    if (end) {
      const days = Math.ceil((new Date(end).getTime() - Date.now()) / DAY);
      const day = String(end).slice(0, 10);
      if (days < 0) {
        rows.push({
          kind: 'subscription',
          title: 'Aapka plan khatam ho gaya',
          body: 'Booking lene ke liye plan renew karein.',
          link: '/subscription',
          dedupe_key: `sub:${day}:expired`,
        });
      } else if (days <= 5) {
        rows.push({
          kind: 'subscription',
          title: `Aapka plan ${days} din me khatam hoga`,
          body: 'Renew karna na bhoolein.',
          link: '/subscription',
          dedupe_key: `sub:${day}:soon`,
        });
      }
    }
  }

  if (!rows.length) return;
  await supabase
    .from('user_notifications')
    .upsert(rows.map((r) => ({ ...r, user_id: userId })), { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true });
}
