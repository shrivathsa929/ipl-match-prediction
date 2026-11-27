const express = require('express');
const router = express.Router();
const { supabase, supabaseAdmin } = require('../supabaseClient');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
  REAL_IPL_TEAMS,
  getCurrentSeason,
  checkAndAutoAdvanceSeason,
  seedSeasonFixtures,
  advanceToSeason
} = require('../services/seasonService');
const {
  resolveMatchWithWinner,
  autoSyncLiveMatchStatusFromInternet,
  getMemoryDelayReason,
  setMemoryDelayReason,
  getSyncStatus
} = require('../services/matchResultService');

/**
 * GET /api/matches/teams
 * Returns real IPL teams information
 */
router.get('/teams', (req, res) => {
  res.json({
    success: true,
    teams: REAL_IPL_TEAMS
  });
});

/**
 * GET /api/matches/sync-live-status
 * Returns real-time autonomous sync telemetry (ESPN Cricinfo live monitor, weather delays, toss status)
 */
router.get('/sync-live-status', (req, res) => {
  res.json({
    success: true,
    ...getSyncStatus()
  });
});

/**
 * POST /api/matches/sync-live-status (Admin or user trigger)
 * Triggers an immediate autonomous internet match synchronization
 */
router.post('/sync-live-status', async (req, res) => {
  try {
    const result = await autoSyncLiveMatchStatusFromInternet();
    res.json({
      success: true,
      message: 'Autonomous internet match sync completed successfully',
      result,
      telemetry: getSyncStatus()
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Sync failed' });
  }
});

/**
 * GET /api/matches/season
 * Returns the currently active IPL season (e.g. 2027, 2028)
 */
router.get('/season', async (req, res) => {
  try {
    const season = await getCurrentSeason();
    res.json({
      success: true,
      current_season: season,
      next_season: season + 1
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/matches/advance-season (Admin)
 * Manually advances tournament to next season (e.g. 2027 -> 2028)
 */
router.post('/advance-season', async (req, res) => {
  try {
    const current = await getCurrentSeason();
    const targetSeason = req.body.season ? parseInt(req.body.season, 10) : current + 1;
    console.log(`[MATCHES API] Manually advancing to IPL season ${targetSeason}...`);

    const result = await advanceToSeason(targetSeason);
    res.json({
      success: true,
      message: `Successfully advanced to IPL ${targetSeason} season!`,
      season: targetSeason,
      fixturesCount: result.fixturesCount
    });
  } catch (err) {
    console.error('Error advancing season:', err);
    res.status(500).json({ error: err.message || 'Failed to advance season' });
  }
});

/**
 * GET /api/matches
 * Returns real IPL matches for the active season (IPL 2027, IPL 2028...)
 * Automatically advances to next year when current season concludes!
 */
router.get('/', async (req, res) => {
  try {
    // 1. Auto-check if current season concluded; advance if so
    await checkAndAutoAdvanceSeason();
    const activeSeason = await getCurrentSeason();

    // 2. Get system settings
    const { data: settings } = await supabase
      .from('system_settings')
      .select('*')
      .eq('id', 1)
      .single();

    // 3. Get matches: maintain current season + previous season's completed matches
    // Since this is a new website, do not consider 2026 matches (only >= 2027)
    let { data: allMatches, error } = await supabase
      .from('matches')
      .select('*')
      .order('match_number', { ascending: true });

    const prevSeason = activeSeason - 1;

    let relevantMatches = (allMatches || []).filter(m => {
      const matchSeason = m.season || parseInt((m.match_date || '').split('-')[0], 10);
      if (!matchSeason || matchSeason < 2027) return false; // Ignore 2026 or older
      if (matchSeason === activeSeason) return true; // Current season matches
      if (matchSeason === prevSeason && m.status === 'COMPLETED') return true; // Only previous year's completed matches
      return false; // Exclude anything older than previous year
    });

    let matches = relevantMatches;

    // 4. Attach user predictions if authenticated
    let userPredictions = {};
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const { data: { user } } = await supabase.auth.getUser(token);
      if (user) {
        const { data: preds } = await supabase
          .from('predictions')
          .select('*')
          .eq('user_id', user.id);

        if (preds) {
          preds.forEach(p => {
            userPredictions[p.match_id] = p;
          });
        }
      }
    }

    const nowUtc = new Date();

    // Determine the earliest match_date that has an uncompleted match in the active season
    // Matches scheduled on later dates cannot be bet on until earlier/today's matches complete
    const uncompletedActiveMatches = (matches || []).filter(m => {
      const matchSeason = m.season || parseInt((m.match_date || '').split('-')[0], 10);
      return matchSeason === activeSeason &&
             ['UPCOMING', 'LIVE', 'IN_PROGRESS', 'TOSS_COMPLETED'].includes(m.status);
    });

    let earliestUncompletedDate = null;
    if (uncompletedActiveMatches.length > 0) {
      const sortedDates = uncompletedActiveMatches
        .map(m => m.match_date)
        .filter(Boolean)
        .sort();
      if (sortedDates.length > 0) {
        earliestUncompletedDate = sortedDates[0];
      }
    }

    const formattedMatches = (matches || []).map(m => {
      const tossDate = new Date(m.toss_time_utc);
      const isTossPassed = nowUtc >= tossDate;
      const minPoints = m.min_prediction || settings?.global_min_prediction || 50;
      const maxPoints = m.max_prediction || settings?.global_max_prediction || 500;
      const matchId = m.id || `${activeSeason}0000-0000-0000-0000-${String(m.match_number || 1).padStart(12, '0')}`;

      const isLockedPendingToday = Boolean(
        earliestUncompletedDate &&
        m.match_date &&
        m.match_date > earliestUncompletedDate &&
        m.status === 'UPCOMING'
      );

      const isPredictionOpen =
        m.status === 'UPCOMING' &&
        (m.predictions_enabled ?? true) &&
        !isTossPassed &&
        !isLockedPendingToday;

      return {
        ...m,
        id: matchId,
        delay_reason: m.delay_reason || getMemoryDelayReason(m.id) || getMemoryDelayReason(matchId) || null,
        season: m.season || activeSeason,
        min_prediction_points: minPoints,
        max_prediction_points: maxPoints,
        is_toss_passed: isTossPassed,
        is_locked_pending_today: isLockedPendingToday,
        lock_reason: isLockedPendingToday ? "Opens after today's match is completed" : null,
        is_prediction_open: isPredictionOpen,
        user_prediction: userPredictions[matchId] || null
      };
    });

    const activeSeasonMatches = formattedMatches.filter(m => m.season === activeSeason);
    const fixturesAnnounced = activeSeasonMatches.length > 0;

    res.json({
      season: activeSeason,
      fixtures_announced: fixturesAnnounced,
      message: fixturesAnnounced
        ? `Official fixtures for IPL ${activeSeason}`
        : `IPL ${activeSeason} fixtures have not been announced yet by BCCI.`,
      settings: settings || {
        current_season: activeSeason,
        initial_virtual_balance: 1000,
        global_min_prediction: 50,
        global_max_prediction: 500
      },
      matches: formattedMatches
    });
  } catch (err) {
    console.error('Error fetching matches:', err);
    res.status(500).json({ error: err.message || 'Failed to fetch matches' });
  }
});

/**
 * POST /api/matches/sync-real (Admin or API trigger)
 * Forces a synchronization of real IPL fixtures for active season into database
 */
router.post('/sync-real', async (req, res) => {
  try {
    const activeSeason = await getCurrentSeason();
    console.log(`[MATCHES API] Syncing real IPL fixtures for season ${activeSeason}...`);
    const seeded = await seedSeasonFixtures(activeSeason);

    res.json({
      success: true,
      message: `Synchronized ${seeded.length} real IPL ${activeSeason} matches successfully`,
      matchesCount: seeded.length,
      season: activeSeason
    });
  } catch (err) {
    console.error('Error syncing real fixtures:', err);
    res.status(500).json({ error: err.message || 'Failed to sync real IPL matches' });
  }
});

/**
 * GET /api/matches/:id
 * Get single match details
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { data: match, error } = await supabase
      .from('matches')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const nowUtc = new Date();
    const isTossPassed = nowUtc >= new Date(match.toss_time_utc);

    const { data: pendingPrior } = await supabase
      .from('matches')
      .select('id')
      .lt('match_date', match.match_date)
      .gte('match_date', '2027-01-01')
      .in('status', ['UPCOMING', 'LIVE', 'IN_PROGRESS', 'TOSS_COMPLETED'])
      .limit(1);

    const isLockedPendingToday = Boolean(pendingPrior && pendingPrior.length > 0 && match.status === 'UPCOMING');

    res.json({
      match: {
        ...match,
        delay_reason: match.delay_reason || getMemoryDelayReason(id) || null,
        is_toss_passed: isTossPassed,
        is_locked_pending_today: isLockedPendingToday,
        lock_reason: isLockedPendingToday ? "Opens after today's match is completed" : null,
        is_prediction_open: match.status === 'UPCOMING' && (match.predictions_enabled ?? true) && !isTossPassed && !isLockedPendingToday
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/matches (Admin only)
 * Create new match fixture
 */
router.post('/', requireAdmin, async (req, res) => {
  try {
    const {
      match_number,
      team1,
      team2,
      team1_short,
      team2_short,
      match_date,
      toss_time_utc,
      venue,
      min_prediction,
      max_prediction
    } = req.body;

    if (!team1 || !team2 || !match_date || !toss_time_utc || !venue) {
      return res.status(400).json({ error: 'Missing required match fields' });
    }

    const matchPayload = {
      match_number: match_number ? parseInt(match_number) : null,
      team1,
      team2,
      team1_short: team1_short || team1.substring(0, 3).toUpperCase(),
      team2_short: team2_short || team2.substring(0, 3).toUpperCase(),
      match_date,
      toss_time_utc,
      venue,
      status: 'UPCOMING',
      predictions_enabled: true,
      min_prediction: min_prediction ? parseInt(min_prediction) : null,
      max_prediction: max_prediction ? parseInt(max_prediction) : null
    };

    const { data: match, error } = await supabaseAdmin
      .from('matches')
      .insert([matchPayload])
      .select()
      .single();

    if (error) throw error;

    // Log admin action
    await supabaseAdmin.from('admin_audit_logs').insert([{
      admin_id: req.user.id,
      action: 'CREATE_MATCH',
      details: { match_id: match.id, team1, team2, toss_time_utc }
    }]);

    res.status(201).json({ success: true, match, message: 'Match created successfully' });
  } catch (err) {
    console.error('Error creating match:', err);
    res.status(500).json({ error: err.message || 'Failed to create match' });
  }
});

/**
 * PUT /api/matches/:id (Admin only)
 * Update match details
 */
router.put('/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const {
      match_number,
      team1,
      team2,
      team1_short,
      team2_short,
      match_date,
      toss_time_utc,
      venue,
      status,
      predictions_enabled,
      min_prediction,
      max_prediction
    } = req.body;

    const updatePayload = {
      match_number: match_number ? parseInt(match_number) : undefined,
      team1,
      team2,
      team1_short,
      team2_short,
      match_date,
      toss_time_utc,
      venue,
      status,
      predictions_enabled,
      min_prediction: min_prediction !== undefined ? (min_prediction ? parseInt(min_prediction) : null) : undefined,
      max_prediction: max_prediction !== undefined ? (max_prediction ? parseInt(max_prediction) : null) : undefined,
      updated_at: new Date().toISOString()
    };

    // Remove undefined keys
    Object.keys(updatePayload).forEach(k => updatePayload[k] === undefined && delete updatePayload[k]);

    const { data: match, error } = await supabaseAdmin
      .from('matches')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    // Log admin action
    await supabaseAdmin.from('admin_audit_logs').insert([{
      admin_id: req.user.id,
      action: 'UPDATE_MATCH',
      details: { match_id: id, updates: updatePayload }
    }]);

    res.json({ success: true, match, message: 'Match updated successfully' });
  } catch (err) {
    console.error('Error updating match:', err);
    res.status(500).json({ error: err.message || 'Failed to update match' });
  }
});

/**
 * POST /api/matches/:id/resolve (Admin only)
 * Mark match completed and resolve predictions (both standard bets and power cards)
 */
router.post('/:id/resolve', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { winner_team } = req.body;

    if (!winner_team) {
      return res.status(400).json({ error: 'Winner team is required to resolve match' });
    }

    const result = await resolveMatchWithWinner(id, winner_team, 'Admin resolved via dashboard');
    res.json(result);
  } catch (err) {
    console.error('Error resolving match:', err);
    res.status(500).json({ error: err.message || 'Failed to resolve match' });
  }
});

/**
 * POST /api/matches/:id/delay-toss (Admin only)
 * Reschedules or delays toss time due to weather (rain, wet outfield, inspection).
 * Re-opens predictions and reverses any premature "MISSED" penalties if toss was delayed!
 */
router.post('/:id/delay-toss', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { delay_minutes, new_toss_time_utc, delay_reason } = req.body;

    const { data: currentMatch, error: fetchErr } = await supabaseAdmin
      .from('matches')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchErr || !currentMatch) {
      return res.status(404).json({ error: 'Match not found' });
    }

    let updatedTossUtc;
    if (new_toss_time_utc) {
      updatedTossUtc = new Date(new_toss_time_utc).toISOString();
    } else if (delay_minutes) {
      const currentToss = new Date(currentMatch.toss_time_utc);
      updatedTossUtc = new Date(currentToss.getTime() + parseInt(delay_minutes, 10) * 60 * 1000).toISOString();
    } else {
      return res.status(400).json({ error: 'Please provide either new_toss_time_utc or delay_minutes' });
    }

    const reason = delay_reason || `Toss delayed due to weather / rain (+${delay_minutes || ''}m)`;
    setMemoryDelayReason(id, reason);

    // Update match with new toss time, keep status UPCOMING, enable predictions
    const updatePayload = {
      toss_time_utc: updatedTossUtc,
      match_date: new Date(updatedTossUtc).toISOString().split('T')[0],
      status: 'UPCOMING',
      predictions_enabled: true,
      updated_at: new Date().toISOString()
    };

    let updatedMatch;
    try {
      const { data: mData, error: mErr } = await supabaseAdmin
        .from('matches')
        .update({
          ...updatePayload,
          delay_reason: reason
        })
        .eq('id', id)
        .select()
        .single();

      if (mErr) throw mErr;
      updatedMatch = mData;
    } catch {
      // Fallback without delay_reason column if not yet present in schema
      const { data: mDataFallback, error: fbErr } = await supabaseAdmin
        .from('matches')
        .update(updatePayload)
        .eq('id', id)
        .select()
        .single();

      if (fbErr) throw fbErr;
      updatedMatch = mDataFallback;
    }

    // If match was previously closed or missed penalties were applied, reverse premature MISSED penalties
    const { data: missedPreds } = await supabaseAdmin
      .from('predictions')
      .select('id, user_id, points')
      .eq('match_id', id)
      .eq('status', 'MISSED');

    let restoredCount = 0;
    if (missedPreds && missedPreds.length > 0) {
      for (const pred of missedPreds) {
        const refundAmount = pred.points || 50;
        const { data: ub } = await supabaseAdmin
          .from('user_balances')
          .select('balance')
          .eq('user_id', pred.user_id)
          .single();

        if (ub) {
          const newBal = ub.balance + refundAmount;
          await supabaseAdmin.from('user_balances').update({ balance: newBal }).eq('user_id', pred.user_id);
          await supabaseAdmin.from('balance_transactions').insert([{
            user_id: pred.user_id,
            amount: refundAmount,
            balance_before: ub.balance,
            balance_after: newBal,
            transaction_type: 'PENALTY_REFUND',
            match_id: id,
            description: `Reversed missed prediction penalty of ${refundAmount} pts (Toss delayed due to weather)`
          }]);
        }
        await supabaseAdmin.from('predictions').delete().eq('id', pred.id);
        restoredCount++;
      }
    }

    // Log admin audit
    await supabaseAdmin.from('admin_audit_logs').insert([{
      admin_id: req.user.id,
      action: 'DELAY_TOSS_TIME',
      details: {
        match_id: id,
        previous_toss: currentMatch.toss_time_utc,
        new_toss: updatedTossUtc,
        reason,
        restored_penalties: restoredCount
      }
    }]);

    const istFormatted = new Date(updatedTossUtc).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });

    res.json({
      success: true,
      match: updatedMatch,
      new_toss_time_utc: updatedTossUtc,
      new_toss_time_ist: istFormatted,
      delay_reason: reason,
      restored_penalties: restoredCount,
      message: `Toss time rescheduled to ${istFormatted} IST (${reason}). Predictions re-opened!`
    });
  } catch (err) {
    console.error('Error delaying toss time:', err);
    res.status(500).json({ error: err.message || 'Failed to delay toss time' });
  }
});

module.exports = router;
