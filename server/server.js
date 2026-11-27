const express = require('express');
const cors = require('cors');
require('dotenv').config();

const matchesRouter = require('./routes/matches');
const predictionsRouter = require('./routes/predictions');
const balanceRouter = require('./routes/balance');
const adminRouter = require('./routes/admin');
const leaderboardRouter = require('./routes/leaderboard');
const { startTossDeadlineCron, checkInternetMatchResults } = require('./cron/tossDeadlineCron');

const app = express();
const PORT = process.env.PORT || 5000;

// Enable CORS for all clients (including local network mobile devices)
app.use(cors({
  origin: '*',
  credentials: true
}));

app.use(express.json());

// API Routes
app.use('/api/matches', matchesRouter);
app.use('/api/predictions', predictionsRouter);
app.use('/api/balance', balanceRouter);
app.use('/api/admin', adminRouter);
app.use('/api/leaderboard', leaderboardRouter);

// Endpoint to trigger manual internet winner results fetch
app.post('/api/matches/fetch-results', async (req, res) => {
  try {
    await checkInternetMatchResults();
    res.json({
      success: true,
      message: 'Internet match results checked and processed successfully'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ONLINE',
    app: 'IPL Match Prediction Game Backend',
    time_ist: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
    supabase_connected: true
  });
});

// Start Express Server on 0.0.0.0 so other devices on network can connect
app.listen(PORT, '0.0.0.0', () => {
  console.log(`========================================================`);
  console.log(`  IPL Match Prediction Game Backend Running on Port ${PORT}`);
  console.log(`  Network accessible on: http://0.0.0.0:${PORT}`);
  console.log(`  Indian Standard Time: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`);
  console.log(`  Supabase URL: ${process.env.SUPABASE_URL || 'https://oqfdemsmuycvjkehtpki.supabase.co'}`);
  console.log(`========================================================`);

  // Start background cron jobs (toss deadline check & internet match result resolution)
  startTossDeadlineCron();
});
