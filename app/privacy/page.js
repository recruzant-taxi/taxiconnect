export const metadata = { title: 'Privacy Policy - TaxiConnect India' };

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 text-sm leading-relaxed text-slate-700">
      <h1 className="text-2xl font-bold text-brand">Privacy Policy</h1>
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
        Draft for the launch version. Please have a lawyer review and finalise this policy (including the Digital
        Personal Data Protection Act requirements) before you go live.
      </p>

      <h2 className="text-lg font-bold text-slate-800">What we collect</h2>
      <p>
        Your name, email, phone number, city, business name, role, KYC documents (ID proof, selfie, driving licence),
        vehicle details and RC, payment account details (UPI ID, QR, bank holder name, IFSC and last 4 digits only),
        bookings, messages, ratings, invoices you create, and subscription payment records.
      </p>

      <h2 className="text-lg font-bold text-slate-800">How we use it</h2>
      <p>
        To verify users, match bookings, run chat, track commissions, resolve disputes, prevent fraud, provide the
        invoice tool, and manage subscriptions.
      </p>

      <h2 className="text-lg font-bold text-slate-800">Who can see what</h2>
      <p>
        Other users see only your name, city, rating and approved vehicle details. Your phone number is shared only with
        the other party of an assigned booking. KYC documents, RC files and payment proofs are private: only you and
        our admins can open them (an agent can see the payment screenshot of a commission paid to them). An invoice link
        you share can be opened by anyone who has the link.
      </p>

      <h2 className="text-lg font-bold text-slate-800">Payments</h2>
      <p>
        Subscription payments are handled by Razorpay. We do not store your card or UPI credentials. We never store a
        full bank account number.
      </p>

      <h2 className="text-lg font-bold text-slate-800">Storage and security</h2>
      <p>
        Data is stored with our infrastructure providers and protected with access rules so that each user can reach
        only what they are allowed to. No system is perfectly secure; please keep your password private.
      </p>

      <h2 className="text-lg font-bold text-slate-800">Your choices</h2>
      <p>
        You can update your profile details in the app. To correct other data or ask for your account to be deleted,
        contact support. Some records (such as invoices and payment history) may be kept as required by law.
      </p>
    </article>
  );
}
