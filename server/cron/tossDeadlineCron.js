const cron = require('node-cron');
const { supabaseAdmin } = require('../supabaseClient');
const { autoSyncLiveMatchStatusFromInternet } = require('../services/matchResultService');
const { checkAndAutoAdvanceSeason } = require('../services/seasonService');

/**
 * Checks for matches whose toss deadline has passed and processes missed prediction point deductions.
 * Only executes if match status is UPCOMING and toss_time_utc <= now.
 */
const checkTossDeadlines = async () => {
  try {
    const nowUtc = new Date().toISOString();

    // Find upcoming matches whose toss deadline has arrived or passed
    const { data: expiredMatches, error } = await supabaseAdmin
      .from('matches')
      .select('id, match_number, team1, team2, toss_time_utc, status, min_prediction')
      .eq('status', 'UPCOMING')
      .lte('toss_time_utc', nowUtc);

    if (error) {
      console.error('[TOSS CRON] Error querying expired matches:', error.message);
      return;
    }

    if (!expiredMatches || expiredMatches.length === 0) {
      return;
    }

    console.log(`[TOSS CRON] Found ${expiredMatches.length} match(es) reaching toss deadline at ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`);

    for (const match of expiredMatches) {
      console.log(`[TOSS CRON] Processing missed predictions for Match #${match.match_number}: ${match.team1} vs ${match.team2} (Toss: ${match.toss_time_utc})`);

      // Invoke atomic stored procedure in PostgreSQL
      const { data: count, error: rpcError } = await supabaseAdmin.rpc('process_missed_predictions', {
        p_match_id: match.id
      });

      if (rpcError) {
        console.error(`[TOSS CRON] Error processing missed predictions for match ${match.id}:`, rpcError.message);
      } else {
        console.log(`[TOSS CRON] Successfully closed Match #${match.match_number}. Deducted missed points from ${count} user(s).`);
      }

      // Ensure status is marked TOSS_COMPLETED to avoid re-evaluating
      await supabaseAdmin
        .from('matches')
        .update({ status: 'TOSS_COMPLETED', updated_at: new Date().toISOString() })
        .eq('id', match.id)
        .eq('status', 'UPCOMING');
    }
  } catch (err) {
    console.error('[TOSS CRON] Unexpected error in cron handler:', err);
  }
};

/**
 * Fully Autonomous 30-Second Online Sync Cycle:
 * 1. Checks internet feeds (ESPN Cricinfo live scores & match JSONs, CricketData) for:
 *    - Weather / rain delays (auto-reschedules toss time, keeps predictions open, refunds premature missed penalties)
 *    - Real toss occurrence (locks predictions immediately, runs missed predictions deduction)
 *    - Match completion (auto-credits 2x payouts and settles power cards)
 * 2. Enforces scheduled toss deadlines for matches that have passed without weather delays
 */
const runAutonomousSyncCycle = async () => {
  try {
    // 1. First run autonomous internet match synchronization
    await autoSyncLiveMatchStatusFromInternet();

    // 2. Then evaluate toss deadlines
    await checkTossDeadlines();
  } catch (err) {
    console.error('[AUTONOMOUS CRON] Error in sync cycle:', err.message);
  }
};

/**
 * Checks for season conclusion to automatically roll over to next year (2027 -> 2028 -> 2029...)
 */
const checkSeasonProgression = async () => {
  try {
    await checkAndAutoAdvanceSeason();
  } catch (err) {
    console.error('[SEASON CRON] Error checking season rollover:', err.message);
  }
};

/**
 * Start the autonomous cron scheduler
 */
const startTossDeadlineCron = () => {
  console.log('[AUTONOMOUS CRON] Starting 100% Hands-Off Internet Match & Weather Sync (Every 30 seconds)...');
  console.log('[SEASON CRON] Starting Multi-Season Progression Monitor (Every 60 seconds)...');

  // Run autonomous sync and toss deadline monitor every 30 seconds
  cron.schedule('*/30 * * * * *', () => {
    runAutonomousSyncCycle();
  });

  // Run season rollover check every 60 seconds
  cron.schedule('*/60 * * * * *', () => {
    checkSeasonProgression();
  });

  // Run immediately on boot
  runAutonomousSyncCycle();
  checkSeasonProgression();
};

module.exports = {
  startTossDeadlineCron,
  checkTossDeadlines,
  runAutonomousSyncCycle
};
