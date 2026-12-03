export const metadata = { title: 'Terms of Use - TaxiConnect India' };

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 text-sm leading-relaxed text-slate-700">
      <h1 className="text-2xl font-bold text-brand">Terms of Use</h1>
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
        Draft for the launch version. Please have a lawyer review and finalise these terms before you go live.
      </p>

      <h2 className="text-lg font-bold text-slate-800">1. What TaxiConnect is</h2>
      <p>
        TaxiConnect India is a business-to-business platform where travel agents, taxi operators, vehicle owners and
        drivers find each other. TaxiConnect only provides the technology. We are not a transport provider and are not
        a party to any trip, price or payment agreed between users.
      </p>

      <h2 className="text-lg font-bold text-slate-800">2. Accounts and verification</h2>
      <p>
        You must give correct information and upload genuine documents. Bookings, chat and posting are available only
        after your KYC is approved. Vehicle type and number cannot be changed after a vehicle is approved. We may reject,
        suspend or block any account at our discretion, especially for false information.
      </p>

      <h2 className="text-lg font-bold text-slate-800">3. Bookings and matching</h2>
      <p>
        A driver can accept only bookings that match an approved vehicle of the required type and features. Once a
        booking is assigned, the rate and commission cannot be changed. After assignment, the agent and the driver can
        see each other's phone number for the trip. Do not misuse these contact details.
      </p>

      <h2 className="text-lg font-bold text-slate-800">4. Commission</h2>
      <p>
        The commission shown on a booking is paid by the driver directly to the agent's verified payment account.
        Pay only to the account shown in the app. The driver marks the payment with UTR or proof, and the agent confirms
        receipt. A commission is "Paid" only when both sides confirm. If the agent does not respond within 48 hours of the
        driver's claim, the case goes to admin. Cash payments cannot be verified and are made at your own risk.
      </p>

      <h2 className="text-lg font-bold text-slate-800">5. Payment accounts</h2>
      <p>
        An agent's payment account is verified by us and then locked. It can be changed only through a request, with a
        waiting period, a limit on how often it can be changed, and not while any commission is pending or in dispute.
      </p>

      <h2 className="text-lg font-bold text-slate-800">6. Disputes and strikes</h2>
      <p>
        Either side can report a problem. Admin reviews the evidence (chat, UTR, screenshots, booking history) and
        decides. Admin's decision on a dispute is final within the platform. A user found to be at fault may receive a
        strike. Reaching the strike limit blocks the account.
      </p>

      <h2 className="text-lg font-bold text-slate-800">7. Subscription</h2>
      <p>
        New verified users get a free trial with a monthly ride limit. After the trial, a paid monthly plan is needed to
        continue taking bookings, chatting and posting. Plans, prices and limits may change with notice. Payments are
        processed by our payment partner. Fees already paid are non-refundable unless required by law.
      </p>

      <h2 className="text-lg font-bold text-slate-800">8. Invoice and bill maker</h2>
      <p>
        The invoice tool helps you prepare trip bills and invoices. You are responsible for the correctness of every
        detail, GST rate, SAC code and tax treatment. We do not give tax advice; please confirm with your Chartered
        Accountant. The tool does not file returns or generate e-invoice IRN.
      </p>

      <h2 className="text-lg font-bold text-slate-800">9. Prohibited use</h2>
      <p>
        No fake bookings, fake vehicles or documents, taking payments outside the rules to avoid commission, abuse or
        harassment, or sharing another person's contact details.
      </p>

      <h2 className="text-lg font-bold text-slate-800">10. Liability and law</h2>
      <p>
        The platform is provided "as is". To the extent allowed by law, TaxiConnect is not liable for losses arising from
        trips, payments between users, or disputes. These terms are governed by the laws of India.
      </p>
    </article>
  );
}
