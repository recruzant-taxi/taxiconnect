# TaxiConnect India - Round 1 to 10

> **Zaroori setup note (uploaded ZIP audit):** Is archive me poora original/base Supabase schema aur purane Round 1–5 setup SQL maujood nahi hain. README ke neeche purane rounds ke kuch historical instructions aise SQL filenames ka zikr karte hain jo is ZIP me nahi hain. Un files ko dhoondhe bina ya database schema verify kiye un steps ko follow na karein. Pehle `sql/00_read_only_security_audit.sql` run karke actual TaxiConnect Supabase schema/policies ka output save karein. `AUDIT-AND-SETUP.md` aur neeche "TaxiConnect security and stability update" section current ZIP ke verified scope ko batata hai.

Round 1: login (email + password), role chunna, profile aur KYC document upload, dashboard.
Round 2: gaadi add karna (RC upload), khali gaadi post karna, khali gaadiyon ka board (filter ke saath).
Round 3: booking post (rate + commission), driver accept, agent assign, trip start/complete, chat, payment account.
Round 5: commission paid flow (UTR proof, dono taraf ki confirmation), rating, subscription payment (Razorpay), payment account change request, admin panel, Terms aur Privacy pages.
Round 4: free Trip Bill / GST Invoice maker (English PDF, duty slip + toll receipts merged into one PDF, share link), phone number after assign, install-as-app (PWA).
Round 6: Taxi Sanchalak jaisa naya look (TaxiConnect ka blue + yellow theme wahi), neeche bottom navigation (Market, My Bookings, +, Chat, Profile), Market me Bookings / Khali Gaadi tabs, My Bookings me Posted / Received tabs + search + filter, naye booking cards (Total, Driver ka rate, Commission), Profile hub (/account), aur booking kholne par **Route aur km ka map**. Koi purana function hataya nahi gaya, sab Profile hub, Dashboard ya Market me mil jayenge.

### Round 11 (Ola autocomplete, Google map panel, language fixes)
- **Jagah ka dropdown:** booking post/edit aur khali gaadi post me "Kahan se / Kahan tak" likhte hi Ola Maps ke suggestions aate hain (`components/PlaceInput.js`, `app/api/places`). Chunne par sahi coordinates save hote hain aur km unhi se nikalta hai.
- **Map:** Leaflet hata diya. Map Google ka apna panel (iframe, bina key). Km/samay Ola Maps se (`app/api/route-km`, key `OLA_MAPS_API_KEY` sirf server par).
- **Location Ola se:** booking ke pickup/drop ke coordinates (Market card ka "kitna door") ab Ola se aate hain. Purani bookings ke coordinates purane rehte hain.
- **Card par km:** `sql/round11_route_km.sql` Supabase SQL Editor me chalayein (bina iske bhi booking post hoti hai, bas km nahi dikhta).
- **Language:** chat tabs, signup ke hints, payout errors, home page text, notification text English me theek kiye.

### Round 10 (Language: English default, Hindi, Hinglish)
- **Available languages:** English, हिन्दी and Hinglish (Roman Hindi). English default hai. Signup par language chunein; baad me Profile > General > Language se badal sakte hain. Language account me save hoti hai, to doosre phone par login karne par bhi wahi rehti hai.
- Baad me badalne ke liye: **Profile > General > Language**. Page reload nahi hota. (Login se pehle upar dropdown bhi hai.)
- App ka lagbhag saara text translate hota hai (`tx("...")` har jagah). Kisi text ka translation na ho to wo Hinglish me hi dikhta hai.
- Naya text likhte waqt: component me `const tx = useT();` (import `@/lib/i18n/provider`) aur `tx("Hinglish text")`. English/Hindi translation `lib/i18n/en.js` aur `lib/i18n/hi.js` me key = wahi Hinglish text.
- Nayi language jodne ke liye: `lib/i18n/<code>.js` banao, `lib/i18n/index.js` me `DICTS` aur `LANGS` me jodo.
- Abhi translate nahi: admin panel, Terms/Privacy pages, invoice PDF (hamesha English), aur database se aane wali notifications (jaise "Nayi booking: ..."), jo save hui hui bhasha me hi dikhti hain.

### Round 9 (home = market, sabhi roles, per-booking chat)
- Login ke baad seedha **Market** khulta hai.
- **Sabhi roles** booking, gaadi aur khali gaadi post kar sakte hain (KYC approved hone par). SQL: `sql/round9_all_roles_chat.sql` (round6b, 7, 8 ke baad, deploy se pehle).
- **Customer ka naam aur mobile** booking post/edit me zaroori.
- **Market card** me Map dekhein, Chat, Accept; **khali gaadi card** me Map, Chat, Booking share karein.
- **Chat booking ya khali gaadi ke hisaab se alag**: har chat ke upar booking ki jaankari (TC ID, route, rate) aur Accept, Map, Payment ke buttons. Khali gaadi ki chat me apni open booking share kar sakte hain (booking post karna zaroori nahi).
- Driver ke liye selfie, ID proof aur driving licence pehle se KYC me zaroori hain.

### Round 8 (booking edit, card tap fix)
- **Booking edit:** booking post karne wala, jab tak driver assign nahi hua, `Booking edit karein` se sab kuch badal sakta hai. Jin drivers ne accept kiya hai unhe notification jata hai. SQL: `sql/round8_edit_booking.sql` (round6b aur round7 ke baad, deploy se pehle).
- **Card ek tap me khule:** tap karte hi booking ki basic jaankari turant dikhti hai, document-expiry banner ab neeche (content ko dhakka nahi deta), aur Market list location aane tak (max 2.5 second) skeleton dikhati hai taaki beech me khisake nahi.

### Round 7 (booking complete flow, speed, Google Maps)
- **Booking complete:** Driver "Trip poori hui" dabaye to GPS se drop shehar ki doori check hoti hai (30 km ke andar = verified) aur commission 24 ghante baad release hone layak. Agar agent pehle poori mark kare, to commission **hold** hoti hai jab tak driver "customer drop ho gaya" confirm na kare (48 ghante). Driver drop ke paas ho to app yaad dilata hai.
- **Speed:** tap delay hata, session/profile yaad rakhe jaate hain, loading skeleton, bell/banner kam baar query, indexes.
- **Map:** free OpenStreetMap + Leaflet (koi API key nahi chahiye). Google Maps hata diya gaya hai.
- **SQL:** `sql/round7_completion_and_speed.sql` chalao (round6b ke baad, deploy se pehle).
- **Abhi bhi baaki:** asli escrow (paisa rokna aur release). Abhi sirf release ke niyam aur status app me hain, paisa nahi hilta.

### Round 6b (market, notifications, documents)
- **+ button:** Booking post, Khali gaadi, Invoice, teeno sabhi users ko.
- **Market:** sabhi users ki open bookings aur khali gaadiyan. Aapki location (GPS, na mile to profile ka shehar) se jaane wali sabse upar, scroll karne par paas ke shehron ki.
- **One Way / Round Trip:** booking post me chunna padta hai, card aur detail me dikhta hai.
- **Booking ID:** har booking ko `TC1000001` jaisa unique ID milta hai (card, detail, search, commission me).
- **Alerts toggle:** on karne par har nayi booking/khali gaadi ki notification. Bell icon se list. Document aur plan ke renewal reminder hamesha aate hain.
- **Documents (/documents):** RC, Insurance, PUC, Permit, Fitness, Driving Licence. File upload, issue aur expiry date (manual, ya auto-detect). Expiry se 30 din pehle se screen par banner.

**Naye setup steps (order important):**
1. Supabase SQL Editor me `sql/round6b_market_notifications_documents.sql` chalayein, code deploy karne se PEHLE.
2. (Optional) Auto-detect ke liye Vercel me `ANTHROPIC_API_KEY` daalein. Bina key ke dates manual bharni hongi.
3. Supabase > Database > Replication me `user_notifications` table ka Realtime on dikhna chahiye (SQL ye khud kar deti hai).

### Round 6 ke baad ek kaam
1. `npm install` apne aap Vercel par chalega (naya package: `leaflet`, map ke liye).
2. Supabase > SQL Editor me `sql/round6_vehicle_types.sql` chalayein (Step 1 ka select pehle dekh lein). Isse Hatchback, Sedan, Ertiga, SUV, Innova, Innova Crysta, Force Traveller, Bus gaadi types me aa jayenge (jo pehle se hain wo dobara nahi judte).
3. Map free OpenStreetMap + OSRM se chalta hai (koi key nahi). Yeh halke use ke liye theek hai. Zyada users hone par `lib/maps.js` me paid map service lagani chahiye.

## TaxiConnect security and stability update

- `lib/hooks.js` uses one shared Supabase auth-state listener for the app instead of one listener per component.
- Async booking, rating, commission, invoice and document actions now clear their busy state after errors as well as successful requests.
- Razorpay checkout verification checks the server-side payment record and asks Razorpay for the payment's captured status, order, INR currency and exact amount before subscription activation.
- The webhook accepts signed `payment.captured` events and checks the stored order amount/currency before activation.
- OCR validates the encoded file size and base64 payload and has an upstream timeout. A durable shared rate limiter is still required before public OCR traffic.
- Basic browser security headers and route error boundaries are included.
- `sql/00_read_only_security_audit.sql` is a read-only report. Run it first and save all six result sets. It does not change your database.
- `sql/round12_rpc_privileges.sql` narrows direct execution of the app's security-definer RPCs. Run only after reviewing the read-only audit and after the earlier round migrations.
- The ZIP still does not include the original full database bootstrap schema. RLS, all tables, views, Storage policies and grants cannot be certified until the actual Supabase audit results are reviewed.

**Supabase SQL order:** first run the read-only `sql/00_read_only_security_audit.sql` and save results. For a fresh/previously migrated project, use the original project setup SQL first (not included in this ZIP), then `round6_vehicle_types.sql`, `round6b_market_notifications_documents.sql`, `round7_completion_and_speed.sql`, `round8_edit_booking.sql`, `round9_all_roles_chat.sql`, `round10_route_km.sql` (or `round11_route_km.sql`, not both; they are duplicates), and finally `round12_rpc_privileges.sql`. Do not run incremental migrations on an unknown schema without a database backup and review.

## Step 1: Zip kholo
Zip ko extract karo. Andar `package.json`, `app`, `components`, `lib` jaisi files dikhengi.

## Step 2: GitHub par daalo
1. github.com par **New repository** banao (naam: `taxiconnect-app`, **Private** rakho).
2. "uploading an existing file" par click karo.
3. Extract hue folder ke **andar ki saari files aur folders** drag karke daalo
   (`package.json` repo ke sabse upar dikhna chahiye, kisi folder ke andar nahi).
4. **Commit changes** dabao.

## Step 3: Supabase ki keys nikalo
Supabase > apna project > **Project Settings > API**
- **Project URL** copy karo
- **anon / publishable key** copy karo
(service_role ya secret key kabhi mat daalna.)

## Step 4: Vercel par chalao
1. vercel.com par GitHub se login karo.
2. **Add New > Project** > apna `taxiconnect-app` repo **Import** karo.
3. **Environment Variables** me ye 2 daalo:
   - `NEXT_PUBLIC_SUPABASE_URL`  = Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = anon/publishable key
4. **Deploy** dabao. 2-3 minute me ek link milega.

## Step 5: Supabase ko link batao
Supabase > **Authentication > URL Configuration** > **Site URL** me Vercel wala link daalo.

## Step 6: Test karo
1. Link kholo > **Naya account** > Driver chuno > account banao.
2. **Profile** me naam, shehar, mobile number daalo aur documents upload karo.
3. Supabase > **Table Editor > profiles** > apni row me `kyc_status` ko `approved` karo.
4. App me Home par refresh karo: "Free trial chalu hai: 90 din baaki" dikhna chahiye.
   (Table Editor me `subscriptions` table me bhi ek `trial` row banegi.)

## Step 7: Pehla admin
Apne email se signup karne ke baad Supabase SQL Editor me chalao:

    update profiles set role = 'admin', kyc_status = 'approved'
    where id = (select id from auth.users where email = 'aapka@email.com');

## Agar kuch na chale
- Build fail: Vercel ka error text copy karke bhejo.
- "Supabase ki keys nahi mili": Step 4 ke Environment Variables dobara check karo, phir **Redeploy** karo.
- "Profile load nahi hui": Supabase me database SQL setup chala hona chahiye.


## Round 2 update kaise karein (Round 1 pehle se chal raha ho to)
1. Naye zip ko extract karo.
2. GitHub repo me **Add file > Upload files** se saari files dobara daalo (same naam wali files replace ho jayengi).
3. Commit karo. Vercel apne aap naya version bana dega (1-2 minute).
4. Naya SQL ya naya setting kuch nahi chahiye.

## Round 2 test kaise karein
Gaadi add karne aur khali gaadi post karne ke liye **Driver** account chahiye (aapka agent account sirf board dekh sakta hai).

1. Doosre browser ya incognito window me naye email se **Driver** account banao.
2. Profile + documents upload karo. Supabase **Table Editor > profiles** me us driver ki `kyc_status` = `approved` karo.
3. Driver account me **Gaadiyan > Gaadi add karein**: type, number, RC upload karo.
4. Supabase **Table Editor > vehicles** me us gaadi ka `status` = `approved` karo.
5. Driver account me **Khali Gaadi > Meri khali gaadi post karein** se post banao.
6. Apne agent account me **Khali Gaadi** kholo. Driver ki post dikhni chahiye, filter bhi try karo.
7. Galat test: driver ko approve hone se pehle post karne do. App ko saaf message dikhana chahiye.


## Round 3 update kaise karein
Round 2 jaisa hi: zip extract karo, saari files GitHub par dobara upload karo (same naam wali replace ho jayengi), Commit karo, Vercel khud redeploy karega. Naya SQL nahi chahiye.

## Round 3 test kaise karein
Aapke paas 2 account hone chahiye: **Agent** (jo aap pehle se use kar rahe ho) aur **Driver** (Round 2 me banaya, KYC approved, ek approved gaadi ke saath).

**Pehle ek zaroori kaam (sirf agent ke liye):**
1. Agent account me **Payment account** kholo aur apni UPI ID jodo.
2. Supabase **Table Editor > payout_accounts** me us row ka `verified` = `true` karo.
(Bina verified account ke commission wali booking assign nahi hoti.)

**Test:**
1. Agent: **Bookings > + Nayi booking**. Gaadi ka type wahi chuno jo driver ki approved gaadi ka hai. Rate 1200, commission 300 daalo. Total 1500 dikhna chahiye.
2. Driver: **Bookings** kholo. Booking "Nayi bookings" me dikhni chahiye. Kholkar **Main yeh booking lunga** dabao.
3. Agent: us booking ko kholo, driver ka request dikhega. **Assign karein** dabao.
4. Dono: booking me **Chat** try karo.
5. Driver: **Trip start karein**, phir **Trip poori hui**.

**Galat tests (app ko rok dena chahiye):**
- Alag type ki gaadi wala driver us booking ko dekh hi na paye.
- Commission total ke 20% se zyada daalo: error aana chahiye.
- Driver request kar de, uske baad agent rate badalne ki koshish kare: DB rok dega.

**Khali gaadi se booking:** Agent **Khali Gaadi** board par kisi post par **Booking dein** dabaye. Booking form pehle se bhara milega aur wo booking sirf usi driver ko dikhegi.


## Round 4 update kaise karein
1. **Pehle database:** Supabase SQL Editor me `taxiconnect_round4_invoice_setup.sql` ka poora text paste karke **Run** karo (sirf ek baar).
2. Naye zip ki saari files GitHub par dobara upload karo (same naam wali replace ho jayengi) aur Commit karo.
   Naya package (`pdf-lib`) Vercel khud install kar lega.
3. Vercel ka naya deploy poora hone do (2-3 minute).

## Round 4 test kaise karein
**Invoice (kisi bhi account se, KYC ki zaroorat nahi):**
1. Menu me **Invoices > Business profile** bharo. Pehle bina GST ke try karo (Trip Bill banega).
2. **+ New**: customer, trip, charges bharo (quick buttons se base fare, extra km, toll jaise charges jodo).
3. Bill banne ke baad: **Add a document** se toll slip ki photo ya PDF jodo.
4. **Duty slip** wala box tick rakho. **Download merged PDF** dabao. PDF me order hoga: Invoice, Duty slip, Annexure 1, 2...
5. **Share PDF** (mobile par seedha WhatsApp) aur **Send on WhatsApp** (link). Link ko incognito window me kholkar dekho, bina login ke bill dikhna chahiye.
6. Business profile me **GST registered** tick karke (GSTIN ke saath) doosra bill banao. GST rate 5%, CGST+SGST aur IGST dono test karo (customer ka state badal kar).
7. **Cancel invoice** dabao: PDF par CANCELLED watermark aana chahiye.

**Phone number:** Round 3 ki tarah booking assign karo. Assign ke baad booking page par **Show contact number** dikhega, aur **Create invoice / bill** ka button bhi.

**App install:** Android Chrome me site kholo, Home par **Install app** button aayega. iPhone Safari me Share > Add to Home Screen.


## Round 5 update kaise karein
1. **Database:** Supabase SQL Editor me `taxiconnect_round5_setup.sql` paste karke **Run** karo (sirf ek baar).
2. Naye zip ki saari files GitHub par dobara upload karo aur Commit karo.
3. **Vercel > Project > Settings > Environment Variables** me ye naye (SECRET) variables jodo:
   - `SUPABASE_SERVICE_ROLE_KEY`: Supabase > Project Settings > API > **service_role** (secret) key
   - `RAZORPAY_KEY_ID` aur `RAZORPAY_KEY_SECRET`: Razorpay Dashboard > Settings > API Keys (pehle **Test mode** ki keys)
   - `RAZORPAY_WEBHOOK_SECRET`: koi bhi lamba random password (neeche step 4 me wahi Razorpay me daalna hai)
   Inme se kisi ke aage `NEXT_PUBLIC_` mat lagana aur kisi ko share mat karna.
4. **Razorpay webhook (zaroori nahi, par behtar):** Razorpay Dashboard > Settings > Webhooks > Add new:
   URL = `https://<aapki-site>/api/razorpay/webhook`, Secret = wahi `RAZORPAY_WEBHOOK_SECRET`, Event = `payment.captured`.
5. Variables jodne ke baad Vercel me **Redeploy** karna padta hai.

## Round 5 test kaise karein
**Commission (2 account: agent aur driver, booking assign ho chuki ho, commission 0 se zyada):**
1. Driver: booking page par **Commission** card: agent ka verified UPI dikhega, **Pay with UPI app** button, phir UTR daalo (ya screenshot) aur **I have paid**.
2. Agent: usi booking par driver ka UTR dikhega. **Payment received** dabao: status **Paid** ho jana chahiye.
3. Wahi UTR doosri booking par daalo: error aana chahiye (ek UTR ek hi baar).
4. Naya case: driver paid kare, agent confirm na kare, **Report a problem** dabao: dispute ban jana chahiye.

**Rating:** Trip complete karne ke baad dono taraf **Rating** card se stars do.

**Payment account change:** Verified account ke baad **Payment account** page par **Change request**. 24 ghante pehle admin approve nahi kar payega.

**Admin panel:** Admin account se **Admin** menu: KYC approve, gaadi approve, payment account verify, disputes (decision note, strike), users (block/unblock).

**Subscription:** **Plan aur payment** page > Subscribe. Razorpay **test mode** me Razorpay ke diye test UPI/card se pay karo. Payment ke baad plan active dikhna chahiye. Live payment ke liye Razorpay account ki business verification (KYC) puri honi chahiye.

## Digital signature update
1. Supabase SQL Editor me `taxiconnect_signature_update.sql` paste karke **Run** karo (sirf ek baar).
2. Naye zip ki saari files GitHub par dobara upload karo aur Commit karo.
3. App me **Invoices > Business profile** me neeche **Digital signature** milega:
   - **Draw signature**: ungli ya mouse se box me sign karo, **Use this signature** dabao.
   - **Upload signature photo**: safed kaagaz par kaale pen se sign ki photo daalo. Safed background apne aap hat jata hai.
   - Phir **Save business profile** dabana mat bhoolna.
4. Test: naya invoice banao aur PDF download karo. Signature "For <business name>" ke neeche, signature line ke upar dikhna chahiye.

Dhyan rahe: signature sirf **naye** invoices par aata hai. Purane (pehle se issue ho chuke) invoice waise hi rehte hain; unhe chahiye to **Duplicate as new** se naya bana lo.


## Email verification redirect (important)

The app sends signup confirmation links to `/auth/callback` on the same TaxiConnect host.
In Supabase Dashboard → Authentication → URL Configuration:

- Site URL: `https://taxiconnect-black.vercel.app`
- Redirect URL allow-list: `https://taxiconnect-black.vercel.app/**`
- Add your Vercel preview hostname pattern separately if you use preview deployments.

After deploying this code, test signup with a new email address. The link should return to
`https://taxiconnect-black.vercel.app/auth/callback` and then open `/profile`. Do not use
`vercel.com` as the Supabase Site URL; that is Vercel's dashboard domain, not the TaxiConnect app.

## Four-role model

The signup UI now offers only Driver, Operator and Agency; Admin is provisioned separately.
Before enabling the role update in production, take a fresh database backup and run
`sql/round14_four_role_model.sql` after the previously applied TaxiConnect migrations.
It maps legacy `agent` and `owner` profiles to `agency`. The old PostgreSQL enum label
`owner` may remain as an unused legacy label because PostgreSQL cannot safely drop an enum
label in-place. Admin is excluded from the marketplace insert triggers.
