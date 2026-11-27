# 🏆 IPL Match Prediction Game – Complete Web Application

A full-stack, responsive Indian Premier League (IPL) Match Prediction Game website where users register, receive virtual points (no monetary value/cash betting), and predict match outcomes before the scheduled toss time in Indian Standard Time (IST).

---

## 🚀 Key Highlights & Architectural Features

1. **Strict Server-Side IST Toss Deadline Enforcement**:
   - Each match has its own independent prediction deadline (scheduled toss time in IST).
   - Once toss time arrives, predictions for that match automatically lock.
   - Evaluated server-side against UTC timestamps compared with `NOW()`, so client-side clock tampering or developer tools cannot bypass deadlines.

2. **Automated Missed Match Point Deduction Worker**:
   - Built-in background cron scheduler runs every 30 seconds (`server/cron/tossDeadlineCron.js`).
   - If a registered user did not submit a prediction before the toss deadline, the minimum prediction amount (e.g., 50 points) is automatically deducted from their virtual points balance.
   - Atomic safeguards: Deducts exactly once per user per match, records transaction with reference ID, and strictly prevents negative balances (`GREATEST(0, balance - min_points)`).

3. **Authentic Real IPL Fixtures & Franchises**:
   - Zero dummy placeholder matches or mock team names.
   - All 10 official IPL franchises included with authentic colors, badges, and home stadiums:
     - Chennai Super Kings (CSK) – MA Chidambaram Stadium, Chepauk, Chennai
     - Mumbai Indians (MI) – Wankhede Stadium, Mumbai
     - Royal Challengers Bengaluru (RCB) – M. Chinnaswamy Stadium, Bengaluru
     - Kolkata Knight Riders (KKR) – Eden Gardens, Kolkata
     - Gujarat Titans (GT) – Narendra Modi Stadium, Ahmedabad
     - Rajasthan Royals (RR) – Sawai Mansingh Stadium, Jaipur
     - Sunrisers Hyderabad (SRH) – Rajiv Gandhi International Stadium, Hyderabad
     - Delhi Capitals (DC) – Arun Jaitley Stadium, Delhi
     - Lucknow Super Giants (LSG) – BRSABV Ekana Cricket Stadium, Lucknow
     - Punjab Kings (PBKS) – Maharaja Yadavindra Singh Stadium, New Chandigarh
   - Integrated with `server/services/realCricketService.js` supporting live fetching from CricketData / Cricbuzz APIs and automatic schedule synchronization.

4. **100% Free-to-Play Virtual Economy**:
   - No deposits, no withdrawals, no cash prizes, and no payment gateways.
   - Every new user receives an administrator-configurable initial virtual points balance (default 1,000 pts).
   - Correct predictions receive double points (2x stake return) when an administrator marks the match completed and declares the winner.

4. **Complete Dual Role Architecture**:
   - **Predictor (User)**: Registration, login, live IST countdown dashboard, today's & upcoming fixtures, interactive prediction modal with quick stake chips, prediction ledger, and balance history.
   - **Administrator**: User balance management (individual adjustment, bulk common balance, wipe all), prediction limit configuration (global min/max & per-match overrides), match scheduler with IST datetime pickers, match result settler with automatic payout distribution, prediction inspection registry, and audit trail logs.

---

## 🛠️ Technology Stack

- **Frontend**: React 18, Vite, Tailwind CSS, Lucide Icons, Date-fns
- **Backend**: Node.js v20, Express.js, `node-cron`, `@supabase/supabase-js`
- **Database & Auth**: Supabase PostgreSQL with Row Level Security (RLS), Triggers, Security Definer Stored Procedures, and Supabase Auth (JWT)
- **Timezone**: Indian Standard Time (`Asia/Kolkata` - UTC+05:30)

---

## 📁 Project Structure

```
ipl-match-prediction/
├── client/                          # React Frontend (Vite + Tailwind CSS)
│   ├── src/
│   │   ├── components/
│   │   │   ├── Navbar.jsx           # Top header with balance pill, refresh, links
│   │   │   ├── Footer.jsx           # Free-to-play disclaimer & live IST clock
│   │   │   ├── MatchCard.jsx        # Teams showdown card, countdown, prediction CTA
│   │   │   ├── PredictionModal.jsx  # Team picker, point inputs, quick chips (+50, Max)
│   │   │   ├── CountdownTimer.jsx   # Live countdown ticking down to match toss time
│   │   │   └── ProtectedRoute.jsx   # User & Admin route guards
│   │   ├── pages/
│   │   │   ├── LoginPage.jsx        # User login form
│   │   │   ├── RegisterPage.jsx     # Registration with 1,000 pts welcome banner
│   │   │   ├── UserDashboard.jsx    # User arena dashboard & stats
│   │   │   ├── MatchesPage.jsx      # Filterable match listing (Today, Upcoming, Completed)
│   │   │   ├── PredictionHistoryPage.jsx # Full prediction ledger (Won, Lost, Missed)
│   │   │   ├── ProfilePage.jsx      # User profile, ledger, and Admin role claim
│   │   │   ├── AdminLoginPage.jsx   # Administrator portal & master passkey
│   │   │   ├── AdminDashboard.jsx   # System metrics & quick command hubs
│   │   │   ├── AdminBalanceManagement.jsx # Individual & bulk balance adjustments
│   │   │   ├── AdminMatchManagement.jsx   # Add/edit fixtures in IST, declare winners
│   │   │   ├── AdminPredictionManagement.jsx # All users' predictions
│   │   │   └── AdminAuditLogs.jsx   # Immutable audit trail
│   │   ├── context/
│   │   │   └── AuthContext.jsx      # Auth state, balance sync, and user profile
│   │   ├── utils/
│   │   │   ├── teams.js             # 10 IPL team colors, short names, formatting
│   │   │   └── time.js              # Indian Standard Time (IST) formatting & conversion
│   │   ├── lib/
│   │   │   └── supabase.js          # Supabase client instance
│   │   ├── App.jsx                  # React Router configuration
│   │   └── main.jsx                 # Application entry point
│   ├── index.html
│   ├── vite.config.js               # Proxy /api to Express backend on port 5000
│   └── tailwind.config.js
│
├── server/                          # Node.js + Express Backend
│   ├── cron/
│   │   └── tossDeadlineCron.js      # 30-sec scheduler checking toss time & running deductions
│   ├── middleware/
│   │   └── auth.js                  # Supabase JWT token verification & admin check
│   ├── routes/
│   │   ├── matches.js               # Fixture feed, user predictions attach
│   │   ├── predictions.js           # Atomic prediction submission & validations
│   │   ├── balance.js               # Balance queries & transaction ledger
│   │   └── admin.js                 # Admin balance, limits, settle match, audit logs
│   ├── supabaseClient.js            # Node 20 WebSocket polyfill & Supabase admin client
│   └── server.js                    # Express application entry point (Port 5000)
│
└── database/
    └── 02_admin_functions_and_seed.sql # Consolidated Stored Procedures & 5 IPL Fixtures
```

---

## ⚡ Setup & Execution Instructions

### 1. Execute SQL Migration in Supabase

1. Open your Supabase project dashboard: [https://supabase.com/dashboard/project/oqfdemsmuycvjkehtpki/sql](https://supabase.com/dashboard/project/oqfdemsmuycvjkehtpki/sql)
2. Open the **SQL Editor**.
3. Copy and paste the contents of `database/02_admin_functions_and_seed.sql`.
4. Click **Run**.
   - This creates all atomic stored procedures (`user_place_prediction`, `admin_set_user_balance`, `admin_set_common_balance`, `admin_create_match`, `admin_resolve_match`, `admin_claim_role`).
   - It also automatically seeds 5 realistic IPL fixtures with IST scheduled toss times!

### 2. Start the Express Backend

In a terminal:
```bash
cd /home/shrivathsa/ipl-match-prediction/server
npm start
```
The server will start on port `5000` and start the Toss Deadline Monitor cron job.

### 3. Start the React Frontend

In a second terminal:
```bash
cd /home/shrivathsa/ipl-match-prediction/client
npm run dev
```
Open your browser at `http://localhost:5173`.

---

## 🔐 Administrator Access

- To access the Admin Portal, either:
  1. Go to `http://localhost:5173/admin/login`
  2. Or log into any registered user account, visit the **Profile** page (`/profile`), and enter the Master Passkey:
     ```
     ipl_admin_master_2026
     ```
- You will immediately receive administrator privileges to access:
  - `/admin/dashboard`
  - `/admin/balances`
  - `/admin/matches`
  - `/admin/predictions`
  - `/admin/audit-logs`
