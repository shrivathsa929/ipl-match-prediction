const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../supabaseClient');
const { requireAuth } = require('../middleware/auth');

/**
 * GET /api/balance
 * Returns the current user's balance, card counts (used & remaining), limits, and recent transactions
 */
router.get('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    // 1. Fetch balance
    const { data: balanceRecord } = await supabaseAdmin
      .from('user_balances')
      .select('balance, total_won, total_lost, updated_at')
      .eq('user_id', userId)
      .single();

    // 2. Fetch system settings for card limit and bet limits
    let totalCardsAllowed = 2;
    let minPrediction = 50;
    let maxPrediction = 500;

    const { data: settings } = await supabaseAdmin
      .from('system_settings')
      .select('*')
      .eq('id', 1)
      .single();

    if (settings) {
      if (settings.total_cards_allowed !== undefined && settings.total_cards_allowed !== null) {
        totalCardsAllowed = parseInt(settings.total_cards_allowed);
      }
      if (settings.global_min_prediction) minPrediction = parseInt(settings.global_min_prediction);
      if (settings.global_max_prediction) maxPrediction = parseInt(settings.global_max_prediction);
    }

    // Check latest audit logs if settings table didn't have total_cards_allowed
    if (totalCardsAllowed === 2) {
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

    // 3. Count cards used by this user (predictions with points: 0 or is_card: true, or POWER_CARD transactions)
    const { data: userPreds } = await supabaseAdmin
      .from('predictions')
      .select('id, points, status')
      .eq('user_id', userId);

    let cardsUsed = 0;
    for (const p of (userPreds || [])) {
      if (p.points === 0 || p.points === '0' || p.is_card === true) {
        cardsUsed++;
      }
    }

    // Also check POWER_CARD transactions as confirmation
    const { data: cardTxs } = await supabaseAdmin
      .from('balance_transactions')
      .select('id')
      .eq('user_id', userId)
      .eq('transaction_type', 'POWER_CARD_PLACED');

    if (cardTxs && cardTxs.length > cardsUsed) {
      cardsUsed = cardTxs.length;
    }

    const cardsRemaining = Math.max(0, totalCardsAllowed - cardsUsed);

    // 4. Fetch recent transactions
    const { data: transactions } = await supabaseAdmin
      .from('balance_transactions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(15);

    res.json({
      balance: balanceRecord?.balance ?? 1000,
      total_won: balanceRecord?.total_won ?? 0,
      total_lost: balanceRecord?.total_lost ?? 0,
      cards_used: cardsUsed,
      total_cards_allowed: totalCardsAllowed,
      cards_remaining: cardsRemaining,
      min_prediction: minPrediction,
      max_prediction: maxPrediction,
      transactions: transactions || []
    });
  } catch (err) {
    console.error('Error fetching balance:', err);
    res.status(500).json({ error: err.message || 'Failed to fetch balance' });
  }
});

/**
 * GET /api/balance/transactions
 * Detailed transaction ledger
 */
router.get('/transactions', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { data: transactions, error } = await supabaseAdmin
      .from('balance_transactions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({ transactions: transactions || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
