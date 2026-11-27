const cron = require('node-cron');
const { supabaseAdmin } = require('../supabaseClient');
const { autoCheckAndResolveFromInternet } = require('../services/matchResultService');
const { checkAndAutoAdvanceSeason } = require('../services/seasonService');

/**
 * Checks for matches whose toss deadline has passed and processes missed prediction point deductions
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
 * Checks in-progress matches on the internet to detect completed match winners,
 * and checks for season conclusion to automatically roll over to next year (2027 -> 2028 -> 2029...)
 */
const checkInternetMatchResults = async () => {
  try {
    const result = await autoCheckAndResolveFromInternet();
    if (result?.resolved > 0) {
      console.log(`[RESULT CRON] Auto-resolved ${result.resolved} match(es) from internet results!`);
    }

    // Check if season concluded and auto-advance
    await checkAndAutoAdvanceSeason();
  } catch (err) {
    console.error('[RESULT CRON] Error in internet match result check:', err.message);
  }
};

/**
 * Start the cron scheduler
 */
const startTossDeadlineCron = () => {
  console.log('[TOSS CRON] Starting Toss Deadline Monitor (Frequency: every 30 seconds)...');
  console.log('[RESULT CRON] Starting Internet Winner Match Result & Multi-Season Monitor (Frequency: every 60 seconds)...');

  // Run toss deadline check every 30 seconds
  cron.schedule('*/30 * * * * *', () => {
    checkTossDeadlines();
  });

  // Run internet match result & season rollover check every 60 seconds
  cron.schedule('*/60 * * * * *', () => {
    checkInternetMatchResults();
  });

  // Run immediately on boot
  checkTossDeadlines();
  checkInternetMatchResults();
};

module.exports = {
  startTossDeadlineCron,
  checkTossDeadlines,
  checkInternetMatchResults
};
