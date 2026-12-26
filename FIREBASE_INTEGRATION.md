# Firebase Integration Guide — ProdTrack Industrial

This frontend is **100% Firebase-ready**. Every UI component talks only to `src/services/dataService.ts` and never reads/writes `localStorage` directly.

Right now, `dataService.ts` uses a persistent reactive `localStorage` store + `BroadcastChannel` for instant multi-tab real-time updates so you can test every role, target calculation, mandatory shortage rule, approval queue, audit trail, and Excel/PDF export immediately.

---

## Step 1: Install Firebase SDK

```bash
npm install firebase
```

## Step 2: Configure Environment Variables

Copy `.env.example` to `.env` and fill in your Firebase project values:

```env
VITE_DATA_PROVIDER=firebase
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

## Step 3: Firestore Collection Mapping

| Local Store Entity | Firestore Collection | Document ID |
|---|---|---|
| `roles` | `roles` | `ADMIN` / `INCHARGE` / `SUPERIOR` |
| `permissions` | `permissions` | permission code |
| `users` | `users` | Firebase Auth `uid` |
| `productionLines` | `production_lines` | auto ID or `lineCode` |
| `shifts` | `shifts` | auto ID or `shiftCode` |
| `dailyTargets` | `daily_targets` | `{date}_{lineId}_{shiftId}` |
| `hourlyTargets` | `hourly_targets` | `{date}_{lineId}_{shiftId}_H{hourNo}` |
| `shortageReasons` | `shortage_reasons` | reason code |
| `hourlyProduction` | `hourly_production` | `{date}_{lineId}_{shiftId}_H{hourNo}` |
| `productionApprovals` | `production_approvals` | auto ID (append-only) |
| `productionRevisions` | `production_revisions` | auto ID (append-only) |
| `auditLogs` | `audit_logs` | auto ID (append-only) |
| `notifications` | `notifications` | auto ID (scoped by `userId`) |

## Step 4: Recommended Firestore Security Rules

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() { return request.auth != null; }
    function me() { return get(/databases/$(database)/documents/users/$(request.auth.uid)).data; }
    function isActive() { return isSignedIn() && me().isActive == true; }
    function isAdmin() { return isActive() && me().roleCode == 'ADMIN'; }
    function hasLine(lineId) { return isAdmin() || (lineId in me().assignedLineIds); }

    match /audit_logs/{id} {
      allow read: if isAdmin();
      allow create: if isActive();
      allow update, delete: if false; // Immutable
    }
    match /production_approvals/{id} {
      allow read: if isActive();
      allow create: if isActive();
      allow update, delete: if false; // Immutable
    }
    match /production_revisions/{id} {
      allow read: if isActive();
      allow create: if isActive();
      allow update, delete: if false; // Immutable
    }
    match /hourly_production/{id} {
      allow read: if isActive() && hasLine(resource.data.lineId);
      allow create: if isActive() && me().accessLevel == 'VIEW_EDIT' && hasLine(request.resource.data.lineId);
      allow update: if isAdmin() || (
        isActive() && hasLine(resource.data.lineId) &&
        resource.data.isLocked == false
      );
      allow delete: if false;
    }
    match /notifications/{id} {
      allow read, update: if isActive() && resource.data.userId == request.auth.uid;
      allow delete: if false;
    }
  }
}
```

## Step 5: Move Sensitive Admin Operations to Cloud Functions

Implement these callable Cloud Functions using the Firebase Admin SDK:
- `adminCreateUser` (creates Firebase Auth user + temp password + Firestore profile)
- `adminResetPassword` (generates temp password + sets `mustChangePassword: true`)
- `submitHourlyProduction` (validates target, shortage rules, line access, writes record + revision + approval + notifications in one Firestore transaction)
- `reviewHourlyProduction` (validates `canApprove`, locks approved records, writes notifications + audit log atomically)
