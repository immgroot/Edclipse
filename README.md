# VAULT LEARN — Private Learning Management System

A private, modern learning management platform designed for personal use and study partners, inspired by the high-utility experience of platforms like Udemy, with a dedicated dark-first design system and zero public clutter.

---

## 🌟 Key Highlights

- **Private Passcode Access**:
  - No usernames, no emails, no public registration.
  - Simply enter **STUDENT_PASSCODE** or **ADMIN_PASSCODE**.
  - Secure server-side validation with zero role leakage on incorrect passcode.
  - HTTP-only, SameSite secure cookie sessions (using JOSE JWT).
- **Abstract Video Architecture**:
  - **Google Drive**: Seamless embedding and preview link handling (paste any Google Drive view link, sharing link, or file ID).
  - **Direct Stream / CDN**: Built-in HTML5 player for direct MP4/WebM/HLS files.
  - **Cloudflare R2 & Bunny Stream**: Native support for modern private storage providers.
  - **YouTube & Vimeo**: Privacy-enhanced player embeds.
- **Server-Side Progress & Resume Engine**:
  - Remembers the exact second where the student stopped watching.
  - Interactive **"Continue from MM:SS"** resume prompt with **[Resume]** and **[Start from beginning]**.
  - Automatic completion tracking at 90% watch time.
  - Seamless **Next / Previous Lecture** navigation with automatic cross-section transitions.
  - Optional **"Autoplay next lecture"** setting.
- **Unified Admin Content Manager**:
  - Fast single-screen curriculum editor: create, edit, reorder, and organize sections and lectures without endless page navigation.
  - Drag-and-drop reordering for both sections and lectures using `@dnd-kit`.
  - Move lectures between sections with a single click.
  - Support for **Draft**, **Published**, and **Archived** states.
  - Strict confirmation dialogs preventing accidental deletions.
- **Study Tools**:
  - **Lecture Notes**: Write personal notes with optional video timestamps (e.g. `07:42`); clicking a timestamp jumps directly to that moment in the video.
  - **Bookmarks**: Star key lectures for quick revision in the dedicated Bookmarks view.
  - **Study Materials**: Download attached lecture resources (PDFs, cheat sheets, code archives).
- **Admin Dashboard & Analytics**:
  - Live counts: Total Courses, Sections, Lectures, and Total Content Duration (e.g. `15h 03m`).
  - Real student activity feed and per-course progress tracking (percentage completed, last active timestamp, and last watched lecture).

---

## 🚀 Quick Start (Local Development)

### 1. Requirements
- Node.js 18+ (tested on Node v24)
- npm or pnpm

### 2. Install Dependencies
```bash
pnpm install
# or
npm install
```

### 3. Environment Variables
Create a `.env` file (copied from `.env.example`):
```env
DATABASE_URL="file:./dev.db"
SESSION_SECRET="c8e6f1a9b2d4e7f3a5c1e9b8d2a6f4e1c7b5a3e9d8f2a1b4c6e7f8a9b0c1d2e3"

# Passcodes
STUDENT_PASSCODE="student123"
ADMIN_PASSCODE="admin123"

# App Branding
NEXT_PUBLIC_APP_NAME="VAULT LEARN"
```

### 4. Database Setup & Seeding
```bash
# Push Prisma schema to SQLite
pnpm exec prisma db push

# Seed sample courses & realistic progress data
node prisma/seed.js
```

### 5. Run the Application
```bash
pnpm run dev
# or for production mode:
pnpm run build
pnpm run start
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser.

- Enter **`student123`** to access the Student Learning Dashboard.
- Enter **`admin123`** to access the Admin Console.

---

## ☁️ Deployment Guide (Vercel & Neon PostgreSQL)

The project is preconfigured for zero-friction deployment to **Vercel** with a **Neon PostgreSQL** database.

### 1. Database Setup with Neon
1. Log in to [Neon Console](https://console.neon.tech/) and select your PostgreSQL database project.
2. Under **Connection Details**, copy your pooled connection string (starts with `postgresql://...` and includes `?sslmode=require`).

### 2. Push Schema to Neon Database
Run this command from your terminal (or local environment with your Neon `DATABASE_URL` set):
```bash
npx prisma db push
```
*(Optional) If you want to populate your Neon database with the initial course and progress structure, run:*
```bash
node prisma/seed.js
```

### 3. Deploy to Vercel
1. Push your repository to GitHub / GitLab / Bitbucket.
2. In [Vercel Dashboard](https://vercel.com/), click **Add New** -> **Project** and import your repository.
3. Configure **Environment Variables** in Vercel:
   - `DATABASE_URL`: `postgresql://...` (your Neon connection string)
   - `SESSION_SECRET`: A secure random string (minimum 32 characters)
   - `STUDENT_PASSCODE`: Your private student passcode
   - `ADMIN_PASSCODE`: Your private admin passcode
   - `NEXT_PUBLIC_APP_NAME`: `VAULT LEARN`
4. **Build & Development Settings**:
   - Framework Preset: **Next.js**
   - Build Command: `prisma generate && next build` (or leave default, as configured in `package.json`)
   - Output Directory: `.next` (default)
5. Click **Deploy**. Vercel will install dependencies, generate the Prisma Client, compile all pages, and launch the production application.

---

## 📹 Adding Google Drive Videos

1. In your Google Drive, right-click the video file and select **Share** -> Change general access to **"Anyone with the link can view"**.
2. Copy the sharing link (e.g. `https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view?usp=sharing`).
3. In the Admin Content Manager:
   - Click **+ Add Lecture**.
   - Select **Video Provider**: `Google Drive`.
   - Paste the link into **Video URL**.
   - Enter title, duration, and click **Save Lecture**.
4. The system automatically parses the Drive File ID and creates the responsive preview embed.

---

## ⌨️ Player Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Play / Pause |
| `←` (Left Arrow) | Seek backward 5 seconds |
| `→` (Right Arrow) | Seek forward 5 seconds |
| `F` | Toggle Fullscreen |
| `M` | Mute / Unmute audio |

---

## 🔒 Security Architecture

- **Zero Client-Side Passcode Leaks**: Passcodes are compared strictly server-side inside `src/lib/auth.ts`. Passcode hashes or secrets are never bundled into client JavaScript.
- **Uniform Error Messages**: Incorrect passcodes return a generic `"Incorrect passcode."` response without disclosing whether student or admin was attempted.
- **Route & API Guardrails**: Next.js edge middleware (`src/middleware.ts`) and server-side checks guard `/admin` and `/api/admin/*`. Students attempting to access admin routes or APIs are blocked immediately.

---

## 💳 Commercial & Payments Architecture (Payments 5.3.2)

Edclipse incorporates an enterprise-grade commercial billing and settlement architecture:

### 1. Server-Authoritative Regional Pricing & Region Locking
- **Zero Client Tampering**: Catalog prices and currency denominations are determined exclusively by the student's registered pricing region:
  - **Pakistan (`PK`)**: Locked to **PKR** (Core: Rs 400.00, Plus: Rs 699.00, Elite: Rs 1,499.00).
  - **India (`IN`)**: Locked to **INR** (Admin-defined exact minor units, e.g. ₹499.00; never fabricated).
  - **Global (`GLOBAL`)**: Locked to **USD** (Core: $2.49, Plus: $3.99, Elite: $7.49).
- **Header Trust Boundary**: Regional detection uses a strict network boundary (Cloudflare verified IP ranges and origin secrets). Direct client header spoofing fails closed to `GLOBAL` (USD).
- **Currency Switcher Removal**: Client currency selectors are disabled across all buyer surfaces. Orders rejecting client overrides with `400 CLIENT_CURRENCY_OVERRIDE_FORBIDDEN`.

### 2. Cross-Currency Bank Settlement Engine
- **Decoupled Settlement**: Students may pay using any verified institutional receiving bank account (USD, PKR, INR).
- **Zero Discount Substitution**: The engine converts the student's locked catalog amount via server-authoritative fixed-point exchange rates. It **never** substitutes the destination country's discounted catalog price:
  - *Example*: A Global Elite ($7.49 USD) student paying via a Pakistani bank account pays **Rs 2,086.00**, not the local Pakistan tier price of Rs 1,499.00.
  - *Example*: A Pakistani Plus (Rs 699.00 PKR) student paying via a USD bank account pays **$2.51 USD**, not the global tier price of $3.99.
- **Integer Micro Math**: All FX calculations use 64-bit integer micros (`1 USD = fxRateMicros / 1,000,000`) with half-up rounding, eliminating floating-point drift.

### 3. Payment Quote Lifecycle & Immutability
- **TTL Enforced**: Settlement quotes include a configurable time-to-live (`quoteExpiresAt`).
- **Fail-Closed Receipts**: Attempts past quote expiration are blocked upon receipt upload with `409 FX_QUOTE_EXPIRED` until refreshed via `refreshQuote: true`.
- **Under-Review Lock**: Once a receipt is submitted (`UNDER_REVIEW`), the attempt and its locked amounts are completely immutable.

### 4. Admin FX Management & Audit History
- **Dual-Mode Engine**: Operates in Manual Mode (default) or Automated Provider Mode (`open.er-api.com`).
- **Manual Overrides**: Per-pair overrides (`fxManualOverridePKR`, `fxManualOverrideINR`) take immediate precedence.
- **Audit Logging**: Every rate change writes to `FxRateHistory` with actor, rate, micros, source, and audit rationale.
- **Freshness Validation**: Missing or stale exchange rates fail closed (`FX_RATE_MISSING`, `FX_RATE_STALE`).
