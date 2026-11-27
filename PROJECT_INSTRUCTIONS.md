# 🏏 IPL Match Prediction Game – Complete Developer & AI Context Guide

> **NOTICE FOR AI ASSISTANTS / DEVELOPERS:**
> When starting any new conversation or making future changes to this codebase, **always read this file first**. It documents the complete architecture, deployed URLs, deployment steps, business rules, and automation mechanisms.

---

## 📌 1. Project Directory & Deployment URLs

- **Local Project Path**: `/home/shrivathsa/ipl-match-prediction`
- **GitHub Repository**: [https://github.com/shrivathsa929/ipl-match-prediction.git](https://github.com/shrivathsa929/ipl-match-prediction.git) (Branch: `main`)
- **Live Frontend (Vercel)**: [https://ipl-match-prediction-phi.vercel.app/](https://ipl-match-prediction-phi.vercel.app/)
- **Live Backend API (Render)**: [https://ipl-match-api.onrender.com](https://ipl-match-api.onrender.com)
- **Database**: Supabase PostgreSQL (`https://oqfdemsmuycvjkehtpki.supabase.co`)

---

## ⚙️ 2. Core Business Logic & Rules

### A. Prediction Placing & Editing
1. **Predictions Before Toss**:
   - Registered users can place a prediction on any upcoming match.
   - **Editing Allowed**: Users can freely edit/change their predicted team and stake **at any time before the match toss deadline**.
2. **Locking at Toss Time**:
   - Once the toss deadline arrives (or the real toss occurs online), predictions are **locked immediately**. No user can place or edit predictions after this point.
3. **Missed Prediction Penalty**:
   - If a registered user fails to submit a prediction for a match before the toss deadline, the minimum prediction amount (e.g. 50 points) is automatically deducted from their virtual balance.
   - Deductions are executed atomically via the PostgreSQL RPC `process_missed_predictions(match_id)`.

### B. 100% Autonomous Hands-off Online Sync (No Admin Monitoring Needed)
- **Admin does NOT need to monitor matches or toss times.**
- The server runs an autonomous background cron every 30 seconds (`server/cron/tossDeadlineCron.js` calling `server/services/matchResultService.js`):
  1. **Weather / Rain Delays**:
     - Connects to ESPN Cricinfo live scores RSS and match JSON feeds.
     - If delay text is detected (`"toss delayed"`, `"delayed by rain"`, `"wet outfield"`, `"inspection at"`):
       - Automatically advances `toss_time_utc`.
       - Resets user countdown timers.
       - Keeps predictions open (`status = 'UPCOMING'`, `predictions_enabled = true`).
       - Sets `delay_reason`.
       - Automatically reverses and refunds any premature `MISSED` penalties that were applied when the scheduled time passed.
  2. **Real Toss Detection**:
     - When the feed indicates the real-world toss took place (`"won the toss and elected to"`):
       - Locks the match (`status = 'TOSS_COMPLETED'`, `predictions_enabled = false`).
       - Deducts missed prediction penalties from users who did not predict.
  3. **Match Result Resolution**:
     - When the match ends (`"won by ..."`), detects the winner franchise:
       - Standard bets: 2x payout credited (stake + win).
       - Power Cards: Balance doubled on win; 50% deducted on loss.
       - Marks match `COMPLETED`.

### C. Multi-Season Auto-Progression
- The current active season is **IPL 2027** (matches from 2026 or earlier are ignored).
- When all matches in the active season conclude, the system automatically advances to next year (`IPL 2028`, `IPL 2029`, etc.) and bulk-seeds fixtures via `server/services/seasonService.js`.

---

## 🚀 3. How to Make Changes & Deploy

Whenever you make any changes to the code:
1. **Test Frontend Build**:
   ```bash
   cd /home/shrivathsa/ipl-match-prediction/client
   npm run build
   ```
2. **Commit & Push to GitHub**:
   ```bash
   cd /home/shrivathsa/ipl-match-prediction
   git add .
   git commit -m "Description of change"
   git push origin main
   ```
3. **Automatic Deployment**:
   - **Render**: Automatically builds and restarts the backend API when `main` branch is pushed.
   - **Vercel**: Automatically builds and deploys the new frontend when `main` branch is pushed.
   - Both redeploy automatically in ~1-2 minutes without any manual upload needed.

---

## 📂 4. Key Files Reference

- **Backend**:
  - `server/server.js`: Express app entrypoint, port 5000.
  - `server/cron/tossDeadlineCron.js`: 30s autonomous sync cycle & 60s season rollover.
  - `server/services/matchResultService.js`: ESPN Cricinfo live feed parsing, weather delay logic, penalty refund, 2x & Power Card payouts.
  - `server/services/seasonService.js`: Season rollover and real IPL team fixtures.
  - `server/routes/matches.js`: `/api/matches` endpoints, sync telemetry, delay toss.
  - `server/routes/predictions.js`: `/api/predictions` placement & editing before toss.
  - `server/routes/admin.js`: `/api/admin` management routes.
- **Frontend**:
  - `client/src/components/MatchCard.jsx`: Teams showdown, live countdown, delay badges.
  - `client/src/components/PredictionModal.jsx`: Stake selector, quick chips, edit prediction.
  - `client/src/pages/MatchesPage.jsx`: Filterable match list with 15s auto-polling.
  - `client/src/pages/UserDashboard.jsx`: User arena, balance, and upcoming clashes.
  - `client/src/pages/AdminDashboard.jsx`: Metrics, sync status, and command shortcuts.
  - `client/src/pages/AdminMatchManagement.jsx`: Manual override & live online sync controls.
- **Database**:
  - `database/COMPLETE_SETUP_ALL_IN_ONE.sql`: Full SQL schema, RLS policies, and stored procedures.
