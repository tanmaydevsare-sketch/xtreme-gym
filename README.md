# XTREME Gym & Fitness Management System

Full-stack gym, studio, and fitness management web application with an integrated Node.js + SQLite REST backend, cryptographic session authentication, RBAC enforcement, POS & Pro Shop, GateCloud access webhooks, and Firebase Cloud Functions / Hosting compatibility.

## Local Run

Requires **Node.js 22.5+** (built-in `node:sqlite`, zero external dependencies needed locally):

```bash
npm start
# or: node server.js
```

Open **http://localhost:5000** in your browser. The SQLite database (`data/xtreme.sqlite`) initializes and seeds automatically on first start.

## Architecture

- **Frontend (`public/`)**: Single-page vanilla ES module application (`public/js/app.js`, `public/js/store.js`, `public/js/views/*`) communicating with `/api/*` via Bearer token authentication.
- **Backend (`backend/` + `server.js`)**:
  - `backend/db.js`: SQLite schema (`node:sqlite`, WAL mode, 35 tables).
  - `backend/auth.js`: `scryptSync` password hashing, HMAC-signed Bearer tokens, server-side RBAC checks, notification outbox & audit logging.
  - `backend/router.js` & `backend/routes_admin.js`: REST API for public bootstrap, auth/password lifecycle, bookings & standby auto-promotion, atomic POS/Shop stock checkout & refunds, GateCloud `G-Token` webhook, member/staff/class/CMS/fitness CRUD, and daily/monthly/yearly reports.
  - `backend/scheduler.js`: Lifecycle job runner for token cleanup, subscription auto-renewals, expirations, and monthly usage resets.
- **Cloud Bridge (`functions/` + `firebase.json` + `firestore.rules`)**: Firebase Cloud Functions v2 adapter routing `/api/**` to `exports.api` and running `exports.scheduledLifecycle`.

## Demo Accounts (Password for all: `xtreme123`)

| Role | Email | Portal | Capabilities |
| :--- | :--- | :--- | :--- |
| **Public / Guest** | — | `/` | Plans, timetable preview, blog articles (`/blogs`), CMS pages (`/pages/about`), contact enquiry, signup |
| **Super Admin** | `admin@xtreme.local` | `/admin` | Full dashboard, Leads, Members, Gate Check-In & GateCloud `G-Token` webhooks, Classes/Templates/Locations, Coaches, Plans/Coupons/Taxes/Gateways, Shop & Order Refunds, Workouts/Diet/Badges, CMS, PAR-Q & Notification Outbox, Reports & Audit Log, Staff/RBAC, Settings |
| **Sales & Front Desk** | `staff@xtreme.local` | `/admin` | RBAC-scoped access: Leads, Members, Gate Check-In, read-only Classes/Plans view, Enquiries & Tasks |
| **POS Cashier** | `pos@xtreme.local` | `/pos` | POS terminal with live SKU search, stock guards, promo coupons (`XTREME20`), tax calculation, Cash/Card checkout & printable receipts |
| **Instructor / Coach** | `coach@xtreme.local` | `/instructor` | Assigned sessions, payroll estimate, roster attendance (`Attended` / `No-Show`), session sign-off, feedback & tasks |
| **Active Member (Pro)** | `member@xtreme.local` | `/member` | Digital QR pass (`4337697146`), class booking with spot/equipment addons & standby waitlist, Workout player & timer, Diet Menus, Badges, Friends, Guest Passes, Pro Shop, Check-in History, Subscription & Billing, Messages, PAR-Q & Change Password |
| **Pending Member** | `pending@xtreme.local` | `/member` | PAR-Q health questionnaire submission & plan activation flow (`4112233445`) |

## Deploy to Firebase

1. Set your Firebase project ID in `.firebaserc` and web credentials in `public/js/firebase-config.js`.
2. Sync backend into functions and deploy:

```bash
npm run predeploy --prefix functions
firebase deploy
```
