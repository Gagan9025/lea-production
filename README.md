# lea-production — ProdTrack Industrial

Enterprise **Industrial Hourly Production Management System** built with React, TypeScript, Vite, Tailwind CSS, Recharts, Excel/PDF exports, and Firebase Cloud Firestore real-time sync.

## Features
- **3 Role Portals**: Main Admin, Zone In-charge, and Line Supervisor (with View Only support)
- **3 Zones & 15 Production Lines**: Zone 1 (Lines 1–6), Zone 2 (Lines 7–10), Zone 3 (Lines 11–15), editable in `src/config/plantStructure.ts`
- **Dedicated 1-to-1 Line Supervisor Assignment** (each supervisor scoped strictly to 1 specific line)
- **Zone-wise Hourly Subtotals & Exact Drop Reasons** (with click-to-filter drop hours)
- **Single Working Hours Schedule**: `8:30 AM – 5:00 PM` (Lunch `12:30 PM – 1:00 PM`, `H1`–`H8`)
- **Smart Target Calculation**: `705 ÷ 8` → `H1–H7 = 88`, `H8 = 89` (Balanced Whole-Unit) or `88.125` (Decimal)
- **Auto-Approve on Target**: `actual ≥ target` auto-approves immediately with no reason required; only drops (`actual < target`) require exact reason & Zone In-charge approval
- **Real-time Multi-Device Sync** via Firebase Cloud Firestore (`lea-production`) + responsive mobile/tablet/desktop UI
- **Excel (`.xlsx`) & PDF (`.pdf`) Exports** and immutable audit history

## Local Development

```bash
npm install
npm run dev
```

## Deploy to Vercel
Import this repository in Vercel (`vercel.json` is preconfigured for Vite SPA builds) and add your `VITE_FIREBASE_*` environment variables from `.env.example`.
