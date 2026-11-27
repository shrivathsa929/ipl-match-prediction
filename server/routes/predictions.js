const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../supabaseClient');
const { requireAuth, requireAdmin } = require('../middleware/auth');

/**
 * POST /api/predictions
 * Submits a match prediction (Standard Bet or Power Card)
 * Validates server-side IST toss deadline, card limits, and available balance
 */
router.post('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { match_id, predicted_team, points, is_card } = req.body;

    const useCard = is_card === true || is_card === 'true';

    if (!match_id || !predicted_team) {
      return res.status(400).json({ error: 'Match ID and predicted team are required' });
    }

    // 1. Fetch match details
    const { data: match, error: matchError } = await supabaseAdmin
      .from('matches')
      .select('*')
      .eq('id', match_id)
      .single();

    if (matchError || !match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    if (!match.predictions_enabled) {
      return res.status(400).json({ error: 'Predictions are disabled for this match' });
    }

    if (match.status !== 'UPCOMING') {
      return res.status(400).json({ error: 'Predictions are closed. Match is no longer upcoming' });
    }

    // 2. SERVER-SIDE TOSS DEADLINE ENFORCEMENT (IST Time Check)
    const nowUtc = new Date();
    const tossTimeUtc = new Date(match.toss_time_utc);

    if (nowUtc >= tossTimeUtc) {
      const tossIstFormatted = tossTimeUtc.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      });
      return res.status(400).json({
        error: `Predictions closed at the scheduled toss time of ${tossIstFormatted} IST`
      });
    }

    // 2b. NEXT-DAY MATCH BETTING RESTRICTION
    // Users can only place bets on next day's matches after today's (or prior) matches are completed
    if (match.match_date) {
      const { data: pendingPriorMatches } = await supabaseAdmin
        .from('matches')
        .select('id, match_number, match_date, status')
        .lt('match_date', match.match_date)
        .gte('match_date', '2027-01-01')
        .in('status', ['UPCOMING', 'LIVE', 'IN_PROGRESS', 'TOSS_COMPLETED'])
        .limit(1);

      if (pendingPriorMatches && pendingPriorMatches.length > 0) {
        return res.status(400).json({
          error: "Predictions for this match are locked. You can only place bets on next day's matches after today's match is completed."
        });
      }
    }

    // 3. Check for existing prediction on this match
    // If prediction exists and toss has not occurred, allow updating prediction before toss deadline!
    const { data: existingPred } = await supabaseAdmin
      .from('predictions')
      .select('*')
      .eq('user_id', userId)
      .eq('match_id', match_id)
      .single();

    if (existingPred && existingPred.status !== 'PENDING') {
      return res.status(400).json({ error: 'This prediction is already concluded and cannot be edited.' });
    }

    const isUpdating = Boolean(existingPred && existingPred.status === 'PENDING');
    const oldIsCard = isUpdating ? (existingPred.is_card === true || existingPred.points === 0) : false;
    const oldPoints = (isUpdating && !oldIsCard) ? parseInt(existingPred.points || 0) : 0;

    // 4. Fetch user balance
    const { data: userBal, error: balError } = await supabaseAdmin
      .from('user_balances')
      .select('balance, total_won, total_lost')
      .eq('user_id', userId)
      .single();

    if (balError || !userBal) {
      return res.status(400).json({ error: 'User balance record not found' });
    }

    // ==========================================
    // CASE A: USER USES A POWER CARD 🃏
    // ==========================================
    if (useCard) {
      // 1. Determine total allowed cards
      let totalCardsAllowed = 2;
      const { data: settings } = await supabaseAdmin
        .from('system_settings')
        .select('*')
        .eq('id', 1)
        .single();

      if (settings?.total_cards_allowed !== undefined && settings?.total_cards_allowed !== null) {
        totalCardsAllowed = parseInt(settings.total_cards_allowed);
      } else {
        const { data: auditLog } = await supabaseAdmin
          .from('admin_audit_logs')
          .select('details')
          .in('action', ['UPDATE_SETTINGS', 'TOURNAMENT_RESET'])
          .order('created_at', { ascending: false })
          .limit(1);

        if (auditLog && auditLog[0]?.details?.total_cards_allowed !== undefined) {
          totalCardsAllowed = parseInt(auditLog[0].details.total_cards_allowed);
        } else if (auditLog && auditLog[0]?.details?.total_cards !== undefined) {
          totalCardsAllowed = parseInt(auditLog[0].details.total_cards);
        }
      }

      // 2. Count cards already used by this user on OTHER matches
      const { data: userPreds } = await supabaseAdmin
        .from('predictions')
        .select('id, points, is_card, match_id')
        .eq('user_id', userId);

      let cardsUsed = 0;
      for (const p of (userPreds || [])) {
        if (isUpdating && p.id === existingPred.id) continue; // Exclude current match being updated
        if (p.points === 0 || p.points === '0' || p.is_card === true) {
          cardsUsed++;
        }
      }

      if (cardsUsed >= totalCardsAllowed) {
        return res.status(400).json({
          error: `You have already used all your available Power Cards (${cardsUsed}/${totalCardsAllowed}). Card option is disabled.`
        });
      }

      // If updating from points to card, refund previously committed stake
      let newBalance = userBal.balance;
      if (isUpdating && oldPoints > 0) {
        newBalance = userBal.balance + oldPoints;
        await supabaseAdmin
          .from('user_balances')
          .update({ balance: newBalance, updated_at: new Date().toISOString() })
          .eq('user_id', userId);

        await supabaseAdmin.from('balance_transactions').insert([{
          user_id: userId,
          amount: oldPoints,
          balance_before: userBal.balance,
          balance_after: newBalance,
          transaction_type: 'PREDICTION_REFUND',
          match_id,
          description: `Refunded ${oldPoints} pts (Switched to Power Card on ${predicted_team})`
        }]);
      }

      if (newBalance <= 0) {
        return res.status(400).json({
          error: 'You need a positive virtual points balance to use a Power Card.'
        });
      }

      let newPred;
      if (isUpdating) {
        const { data: updated, error: upErr } = await supabaseAdmin
          .from('predictions')
          .update({
            predicted_team,
            points: 0,
            is_card: true,
            status: 'PENDING',
            submitted_at: new Date().toISOString()
          })
          .eq('id', existingPred.id)
          .select()
          .single();

        if (upErr) throw upErr;
        newPred = updated;
      } else {
        const { data: ins, error: insErr } = await supabaseAdmin
          .from('predictions')
          .insert([{
            user_id: userId,
            match_id,
            predicted_team,
            points: 0,
            is_card: true,
            status: 'PENDING',
            submitted_at: new Date().toISOString()
          }])
          .select()
          .single();

        if (insErr) throw insErr;
        newPred = ins;
      }

      // Record transaction
      await supabaseAdmin.from('balance_transactions').insert([{
        user_id: userId,
        amount: 0,
        balance_before: newBalance,
        balance_after: newBalance,
        transaction_type: 'POWER_CARD_PLACED',
        match_id,
        description: `🃏 Power Card locked on ${predicted_team} (Win: Double balance, Loss: Deduct half balance)`
      }]);

      return res.status(isUpdating ? 200 : 201).json({
        success: true,
        updated: isUpdating,
        is_card: true,
        cards_used: cardsUsed + 1,
        total_cards_allowed: totalCardsAllowed,
        cards_remaining: Math.max(0, totalCardsAllowed - (cardsUsed + 1)),
        message: isUpdating
          ? `🃏 Power Card prediction updated to ${predicted_team}!`
          : `🃏 Power Card locked on ${predicted_team}! If won, your balance doubles. If lost, half will be deducted.`,
        prediction: newPred,
        new_balance: newBalance
      });
    }

    // ==========================================
    // CASE B: STANDARD PREDICTION WITH AMOUNT 🪙
    // ==========================================
    if (points === undefined || points === null) {
      return res.status(400).json({ error: 'Please enter a prediction amount of points or select Card option' });
    }

    const predictionPoints = parseInt(points);
    if (isNaN(predictionPoints) || predictionPoints <= 0) {
      return res.status(400).json({ error: 'Prediction amount must be a positive number of points' });
    }

    const { data: settings } = await supabaseAdmin
      .from('system_settings')
      .select('*')
      .eq('id', 1)
      .single();

    const minAllowed = match.min_prediction || settings?.global_min_prediction || 50;
    const maxAllowed = match.max_prediction || settings?.global_max_prediction || 500;

    if (predictionPoints < minAllowed) {
      return res.status(400).json({ error: `Minimum prediction amount is ${minAllowed} points` });
    }

    if (predictionPoints > maxAllowed) {
      return res.status(400).json({ error: `Maximum prediction amount is ${maxAllowed} points` });
    }

    const availableBalance = isUpdating ? (userBal.balance + oldPoints) : userBal.balance;
    if (availableBalance < predictionPoints) {
      return res.status(400).json({
        error: `Insufficient virtual points. You have ${userBal.balance} available (+ ${oldPoints} from your current prediction = ${availableBalance} total).`
      });
    }

    const netDifference = isUpdating ? (predictionPoints - oldPoints) : predictionPoints;
    const newBalance = userBal.balance - netDifference;

    if (netDifference !== 0) {
      await supabaseAdmin
        .from('user_balances')
        .update({ balance: newBalance, updated_at: new Date().toISOString() })
        .eq('user_id', userId);
    }

    let newPred;
    if (isUpdating) {
      const { data: updated, error: upErr } = await supabaseAdmin
        .from('predictions')
        .update({
          predicted_team,
          points: predictionPoints,
          is_card: false,
          status: 'PENDING',
          submitted_at: new Date().toISOString()
        })
        .eq('id', existingPred.id)
        .select()
        .single();

      if (upErr) throw upErr;
      newPred = updated;

      if (netDifference !== 0) {
        await supabaseAdmin.from('balance_transactions').insert([{
          user_id: userId,
          amount: -netDifference,
          balance_before: userBal.balance,
          balance_after: newBalance,
          transaction_type: 'PREDICTION_UPDATED',
          match_id,
          description: `Updated prediction on ${predicted_team} (${oldPoints} pts -> ${predictionPoints} pts)`
        }]);
      }
    } else {
      const { data: ins, error: predInsertError } = await supabaseAdmin
        .from('predictions')
        .insert([{
          user_id: userId,
          match_id,
          predicted_team,
          points: predictionPoints,
          is_card: false,
          status: 'PENDING',
          submitted_at: new Date().toISOString()
        }])
        .select()
        .single();

      if (predInsertError) throw predInsertError;
      newPred = ins;

      // Record ledger transaction
      await supabaseAdmin.from('balance_transactions').insert([{
        user_id: userId,
        amount: -predictionPoints,
        balance_before: userBal.balance,
        balance_after: newBalance,
        transaction_type: 'PREDICTION_PLACED',
        match_id,
        description: `Prediction placed on ${predicted_team} for ${predictionPoints} points`
      }]);
    }

    res.status(isUpdating ? 200 : 201).json({
      success: true,
      updated: isUpdating,
      is_card: false,
      message: isUpdating
        ? `Prediction updated to ${predicted_team} for ${predictionPoints} points!`
        : `Prediction placed on ${predicted_team} for ${predictionPoints} points!`,
      prediction: newPred,
      new_balance: newBalance
    });
  } catch (err) {
    console.error('Error placing prediction:', err);
    res.status(500).json({ error: err.message || 'Failed to submit prediction' });
  }
});

/**
 * GET /api/predictions/my
 * Returns current user's prediction history with match details
 */
router.get('/my', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    const { data: predictions, error } = await supabaseAdmin
      .from('predictions')
      .select(`
        id,
        match_id,
        predicted_team,
        points,
        status,
        submitted_at,
        matches (
          id,
          match_number,
          team1,
          team2,
          team1_short,
          team2_short,
          match_date,
          toss_time_utc,
          venue,
          status,
          winner_team
        )
      `)
      .eq('user_id', userId)
      .order('submitted_at', { ascending: false });

    if (error) throw error;

    res.json({ predictions: predictions || [] });
  } catch (err) {
    console.error('Error fetching prediction history:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
