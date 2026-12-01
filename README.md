# TaxiConnect India - Round 1 + 2 + 3

Round 1: login (email + password), role chunna, profile aur KYC document upload, dashboard.
Round 2: gaadi add karna (RC upload), khali gaadi post karna, khali gaadiyon ka board (filter ke saath).
Round 3: booking post (rate + commission), driver accept, agent assign, trip start/complete, chat, payment account.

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
