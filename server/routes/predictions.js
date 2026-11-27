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
    const { data: existingPred } = await supabaseAdmin
      .from('predictions')
      .select('id')
      .eq('user_id', userId)
      .eq('match_id', match_id)
      .single();

    if (existingPred) {
      return res.status(400).json({ error: 'You have already submitted a prediction for this match' });
    }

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

      // 2. Count cards already used by this user
      const { data: userPreds } = await supabaseAdmin
        .from('predictions')
        .select('id, points')
        .eq('user_id', userId);

      let cardsUsed = 0;
      for (const p of (userPreds || [])) {
        if (p.points === 0 || p.points === '0' || p.is_card === true) {
          cardsUsed++;
        }
      }

      const { data: cardTxs } = await supabaseAdmin
        .from('balance_transactions')
        .select('id')
        .eq('user_id', userId)
        .eq('transaction_type', 'POWER_CARD_PLACED');

      if (cardTxs && cardTxs.length > cardsUsed) {
        cardsUsed = cardTxs.length;
      }

      // Check if user has exceeded available cards
      if (cardsUsed >= totalCardsAllowed) {
        return res.status(400).json({
          error: `You have already used all your available Power Cards (${cardsUsed}/${totalCardsAllowed}). Card option is disabled.`
        });
      }

      if (userBal.balance <= 0) {
        return res.status(400).json({
          error: 'You need a positive virtual points balance to use a Power Card.'
        });
      }

      // Insert Card prediction (no points deducted upfront)
      let newPred;
      try {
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
      } catch (err) {
        // Fallback without is_card column if column not yet added
        const { data: insFallback, error: fallbackErr } = await supabaseAdmin
          .from('predictions')
          .insert([{
            user_id: userId,
            match_id,
            predicted_team,
            points: 0,
            status: 'PENDING',
            submitted_at: new Date().toISOString()
          }])
          .select()
          .single();

        if (fallbackErr) throw fallbackErr;
        newPred = insFallback;
      }

      // Record transaction
      await supabaseAdmin.from('balance_transactions').insert([{
        user_id: userId,
        amount: 0,
        balance_before: userBal.balance,
        balance_after: userBal.balance,
        transaction_type: 'POWER_CARD_PLACED',
        match_id,
        description: `🃏 Power Card played on ${predicted_team} (Win: Double balance, Loss: Deduct half balance)`
      }]);

      return res.status(201).json({
        success: true,
        is_card: true,
        cards_used: cardsUsed + 1,
        total_cards_allowed: totalCardsAllowed,
        cards_remaining: Math.max(0, totalCardsAllowed - (cardsUsed + 1)),
        message: `🃏 Power Card locked on ${predicted_team}! If won, your balance doubles. If lost, half will be deducted.`,
        prediction: newPred,
        new_balance: userBal.balance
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

    if (userBal.balance < predictionPoints) {
      return res.status(400).json({
        error: `Insufficient virtual points. You have ${userBal.balance} points, but entered ${predictionPoints} points.`
      });
    }

    // Deduct stake from balance
    const newBalance = userBal.balance - predictionPoints;

    await supabaseAdmin
      .from('user_balances')
      .update({ balance: newBalance, updated_at: new Date().toISOString() })
      .eq('user_id', userId);

    let newPred;
    try {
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
    } catch (err) {
      const { data: insFallback, error: fallbackErr } = await supabaseAdmin
        .from('predictions')
        .insert([{
          user_id: userId,
          match_id,
          predicted_team,
          points: predictionPoints,
          status: 'PENDING',
          submitted_at: new Date().toISOString()
        }])
        .select()
        .single();

      if (fallbackErr) {
        await supabaseAdmin.from('user_balances').update({ balance: userBal.balance }).eq('user_id', userId);
        throw fallbackErr;
      }
      newPred = insFallback;
    }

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

    res.status(201).json({
      success: true,
      is_card: false,
      message: 'Prediction successfully submitted',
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
