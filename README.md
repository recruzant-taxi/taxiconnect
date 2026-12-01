# TaxiConnect India - Round 1

Is round me: login (email + password), role chunna, profile aur KYC document upload, dashboard.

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
