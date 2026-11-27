const express = require('express');
const router = express.Router();
const { supabase, supabaseAdmin } = require('../supabaseClient');

/**
 * GET /api/leaderboard
 * Returns competition ranking, leaderboards, and the requesting user's rank/position
 */
router.get('/', async (req, res) => {
  try {
    // 1. Get all profiles with balances and stats
    const { data: profiles, error: profErr } = await supabaseAdmin
      .from('profiles')
      .select(`
        id,
        full_name,
        username,
        email,
        created_at,
        balance:user_balances(balance, total_won, total_lost)
      `);

    if (profErr) throw profErr;

    // 2. Fetch all predictions to calculate win counts and rates
    const { data: predictions, error: predErr } = await supabaseAdmin
      .from('predictions')
      .select('user_id, status, predicted_amount, payout_amount');

    // Aggregate stats per user
    const userStats = {};
    (predictions || []).forEach(p => {
      if (!userStats[p.user_id]) {
        userStats[p.user_id] = { total: 0, won: 0, lost: 0, missed: 0 };
      }
      userStats[p.user_id].total += 1;
      if (p.status === 'WON') userStats[p.user_id].won += 1;
      if (p.status === 'LOST') userStats[p.user_id].lost += 1;
      if (p.status === 'MISSED') userStats[p.user_id].missed += 1;
    });

    // Format and rank users
    const rankedUsers = (profiles || []).map(u => {
      const balObj = Array.isArray(u.balance) ? u.balance[0] : u.balance;
      const points = balObj?.balance ?? 1000;
      const totalWon = balObj?.total_won ?? 0;
      const totalLost = balObj?.total_lost ?? 0;
      const stats = userStats[u.id] || { total: 0, won: 0, lost: 0, missed: 0 };
      const winRate = stats.total > 0 ? Math.round((stats.won / stats.total) * 100) : 0;

      return {
        id: u.id,
        name: u.full_name || u.username || 'Predictor',
        username: u.username || 'user',
        balance: points,
        total_won: totalWon,
        total_lost: totalLost,
        predictions_count: stats.total,
        won_count: stats.won,
        win_rate: winRate
      };
    });

    // Sort by balance (highest first), then by total_won
    rankedUsers.sort((a, b) => {
      if (b.balance !== a.balance) return b.balance - a.balance;
      return b.total_won - a.total_won;
    });

    // Assign rank: users with same points get the SAME rank position!
    rankedUsers.forEach((u, idx) => {
      if (idx > 0 && u.balance === rankedUsers[idx - 1].balance) {
        u.rank = rankedUsers[idx - 1].rank;
      } else {
        u.rank = idx + 1;
      }
    });

    // Check if requesting user has an auth token
    let currentUserRank = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const { data: { user } } = await supabase.auth.getUser(token);
      if (user) {
        const found = rankedUsers.find(r => r.id === user.id);
        if (found) {
          currentUserRank = {
            rank: found.rank,
            total_competitors: rankedUsers.length,
            balance: found.balance,
            total_won: found.total_won,
            win_rate: found.win_rate,
            percentile: rankedUsers.length > 1
              ? `Top ${Math.max(1, Math.round((found.rank / rankedUsers.length) * 100))}%`
              : 'Top 1%'
          };
        }
      }
    }

    res.json({
      success: true,
      total_competitors: rankedUsers.length,
      current_user: currentUserRank,
      leaderboard: rankedUsers.slice(0, 50) // Top 50 rankers
    });
  } catch (err) {
    console.error('Error fetching leaderboard:', err);
    res.status(500).json({ error: err.message || 'Failed to fetch competition leaderboard' });
  }
});

module.exports = router;
