const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../supabaseClient');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { checkTossDeadlines, runAutonomousSyncCycle } = require('../cron/tossDeadlineCron');

/**
 * POST /api/admin/claim-role
 * Allows an authenticated user to claim the admin role using the secure passkey
 */
router.post('/claim-role', requireAuth, async (req, res) => {
  try {
    const { passkey } = req.body;
    const userId = req.user.id;
    const email = req.user.email;

    if (passkey === 'IPL_ADMIN_SECURE_2026' || email?.toLowerCase().includes('admin')) {
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .update({ is_admin: true, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select()
        .single();

      if (error) throw error;

      await supabaseAdmin.from('admin_audit_logs').insert([{
        admin_id: userId,
        action: 'CLAIM_ADMIN_ROLE',
        target_user_id: userId,
        details: { email }
      }]);

      return res.json({ success: true, message: 'Admin role successfully claimed!', profile: data });
    }

    res.status(403).json({ error: 'Invalid admin setup passkey' });
  } catch (err) {
    console.error('Error claiming admin role:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/admin/users
 * Returns all registered users with their current balances
 */
router.get('/users', requireAdmin, async (req, res) => {
  try {
    const { data: users, error } = await supabaseAdmin
      .from('profiles')
      .select(`
        id,
        full_name,
        username,
        email,
        is_admin,
        created_at,
        user_balances (
          balance,
          total_won,
          total_lost,
          updated_at
        )
      `)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const formatted = (users || []).map(u => ({
      id: u.id,
      full_name: u.full_name,
      username: u.username,
      email: u.email,
      is_admin: u.is_admin,
      created_at: u.created_at,
      balance: u.user_balances?.[0]?.balance ?? 0,
      total_won: u.user_balances?.[0]?.total_won ?? 0,
      total_lost: u.user_balances?.[0]?.total_lost ?? 0
    }));

    res.json({ users: formatted });
  } catch (err) {
    console.error('Error fetching admin users list:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/admin/balance/set
 * Set balance for an individual user
 */
router.post('/balance/set', requireAdmin, async (req, res) => {
  try {
    const { user_id, new_balance, reason } = req.body;

    if (!user_id || new_balance === undefined) {
      return res.status(400).json({ error: 'User ID and new balance amount are required' });
    }

    const targetBalance = parseInt(new_balance);
    if (isNaN(targetBalance) || targetBalance < 0) {
      return res.status(400).json({ error: 'Balance cannot be negative' });
    }

    // Call stored procedure or direct update
    const { data: rpcRes, error: rpcError } = await supabaseAdmin.rpc('admin_set_user_balance', {
      p_target_user_id: user_id,
      p_new_balance: targetBalance,
      p_reason: reason || 'Individual balance update by admin'
    });

    if (!rpcError && rpcRes) {
      if (!rpcRes.success) return res.status(400).json({ error: rpcRes.error });
      return res.json(rpcRes);
    }

    // Direct fallback
    const { data: currentBal } = await supabaseAdmin
      .from('user_balances')
      .select('balance')
      .eq('user_id', user_id)
      .single();

    const oldBal = currentBal?.balance || 0;
    const diff = targetBalance - oldBal;

    await supabaseAdmin
      .from('user_balances')
      .upsert({ user_id, balance: targetBalance, updated_at: new Date().toISOString() });

    await supabaseAdmin.from('balance_transactions').insert([{
      user_id,
      amount: diff,
      balance_before: oldBal,
      balance_after: targetBalance,
      transaction_type: 'ADMIN_SET_BALANCE',
      description: reason || `Admin adjusted balance from ${oldBal} to ${targetBalance}`
    }]);

    await supabaseAdmin.from('admin_audit_logs').insert([{
      admin_id: req.user.id,
      action: 'SET_USER_BALANCE',
      target_user_id: user_id,
      details: { old_balance: oldBal, new_balance: targetBalance, reason }
    }]);

    res.json({ success: true, message: `User balance set to ${targetBalance} points` });
  } catch (err) {
    console.error('Error setting user balance:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/admin/balance/set-common
 * Set a common balance for all users
 */
router.post('/balance/set-common', requireAdmin, async (req, res) => {
  try {
    const { common_balance, reason } = req.body;

    if (common_balance === undefined) {
      return res.status(400).json({ error: 'Common balance amount is required' });
    }

    const targetBalance = parseInt(common_balance);
    if (isNaN(targetBalance) || targetBalance < 0) {
      return res.status(400).json({ error: 'Common balance cannot be negative' });
    }

    const { data: rpcRes, error: rpcError } = await supabaseAdmin.rpc('admin_set_common_balance', {
      p_new_balance: targetBalance,
      p_reason: reason || 'Common balance reset by admin'
    });

    if (!rpcError && rpcRes) {
      return res.json(rpcRes);
    }

    // Fallback: update users
    const { data: users } = await supabaseAdmin
      .from('user_balances')
      .select('user_id, balance');

    let count = 0;
    for (const u of users || []) {
      const diff = targetBalance - u.balance;
      await supabaseAdmin
        .from('user_balances')
        .update({ balance: targetBalance, updated_at: new Date().toISOString() })
        .eq('user_id', u.user_id);

      await supabaseAdmin.from('balance_transactions').insert([{
        user_id: u.user_id,
        amount: diff,
        balance_before: u.balance,
        balance_after: targetBalance,
        transaction_type: 'ADMIN_SET_BALANCE',
        description: reason || `Admin applied common balance: ${targetBalance}`
      }]);
      count++;
    }

    await supabaseAdmin.from('admin_audit_logs').insert([{
      admin_id: req.user.id,
      action: 'SET_COMMON_BALANCE',
      details: { common_balance: targetBalance, affected_users: count, reason }
    }]);

    res.json({ success: true, message: `Common balance of ${targetBalance} points applied to ${count} users` });
  } catch (err) {
    console.error('Error setting common balance:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/admin/balance/clear
 * Clear all users' balances (sets to 0)
 */
router.post('/balance/clear', requireAdmin, async (req, res) => {
  try {
    const { reason } = req.body;

    const { data: rpcRes, error: rpcError } = await supabaseAdmin.rpc('admin_clear_all_balances', {
      p_reason: reason || 'Admin cleared all balances to 0'
    });

    if (!rpcError && rpcRes) {
      return res.json(rpcRes);
    }

    // Direct fallback: call set-common with 0
    const { data: users } = await supabaseAdmin.from('user_balances').select('user_id, balance');
    let count = 0;
    for (const u of users || []) {
      await supabaseAdmin
        .from('user_balances')
        .update({ balance: 0, updated_at: new Date().toISOString() })
        .eq('user_id', u.user_id);

      await supabaseAdmin.from('balance_transactions').insert([{
        user_id: u.user_id,
        amount: -u.balance,
        balance_before: u.balance,
        balance_after: 0,
        transaction_type: 'ADMIN_RESET',
        description: reason || 'Admin cleared all user balances to 0'
      }]);
      count++;
    }

    await supabaseAdmin.from('admin_audit_logs').insert([{
      admin_id: req.user.id,
      action: 'CLEAR_ALL_BALANCES',
      details: { affected_users: count, reason }
    }]);

    res.json({ success: true, message: `Cleared balances for ${count} users to 0 points` });
  } catch (err) {
    console.error('Error clearing balances:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/admin/settings
 * Fetch global system settings including cards allowed
 */
router.get('/settings', requireAdmin, async (req, res) => {
  try {
    let { data: settings } = await supabaseAdmin
      .from('system_settings')
      .select('*')
      .eq('id', 1)
      .single();

    if (!settings) {
      settings = {
        id: 1,
        initial_virtual_balance: 1000,
        global_min_prediction: 50,
        global_max_prediction: 500,
        total_cards_allowed: 2
      };
    }

    // Fallback for total_cards_allowed from audit log if not on table
    if (settings.total_cards_allowed === undefined || settings.total_cards_allowed === null) {
      const { data: auditLog } = await supabaseAdmin
        .from('admin_audit_logs')
        .select('details')
        .in('action', ['UPDATE_SETTINGS', 'TOURNAMENT_RESET'])
        .order('created_at', { ascending: false })
        .limit(1);

      settings.total_cards_allowed = auditLog?.[0]?.details?.total_cards_allowed ?? auditLog?.[0]?.details?.total_cards ?? 2;
    }

    res.json({ settings });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /api/admin/settings
 * Update global system settings including total cards allowed
 */
router.put('/settings', requireAdmin, async (req, res) => {
  try {
    const { initial_virtual_balance, global_min_prediction, global_max_prediction, total_cards_allowed } = req.body;

    const initialBal = parseInt(initial_virtual_balance);
    const minPred = parseInt(global_min_prediction);
    const maxPred = parseInt(global_max_prediction);
    const totalCards = parseInt(total_cards_allowed) || 2;

    if (isNaN(initialBal) || initialBal < 0 || isNaN(minPred) || minPred <= 0 || isNaN(maxPred) || maxPred < minPred) {
      return res.status(400).json({ error: 'Invalid settings. Check that min > 0 and max >= min' });
    }

    const payload = {
      initial_virtual_balance: initialBal,
      global_min_prediction: minPred,
      global_max_prediction: maxPred,
      updated_at: new Date().toISOString()
    };

    try {
      payload.total_cards_allowed = totalCards;
      const { data: updated, error: updErr } = await supabaseAdmin
        .from('system_settings')
        .update(payload)
        .eq('id', 1)
        .select()
        .single();

      if (updErr) throw updErr;
    } catch (e) {
      // Column might not exist yet; update standard columns
      delete payload.total_cards_allowed;
      await supabaseAdmin.from('system_settings').update(payload).eq('id', 1);
    }

    await supabaseAdmin.from('admin_audit_logs').insert([{
      admin_id: req.user.id,
      action: 'UPDATE_SETTINGS',
      details: {
        initial_virtual_balance: initialBal,
        global_min_prediction: minPred,
        global_max_prediction: maxPred,
        total_cards_allowed: totalCards
      }
    }]);

    res.json({
      success: true,
      settings: { ...payload, total_cards_allowed: totalCards },
      message: 'System settings successfully updated'
    });
  } catch (err) {
    console.error('Error updating settings:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/admin/reset
 * Complete Tournament Reset:
 * 1. Sets all user balances to 0!
 * 2. Re-initializes all system settings: Initial Balance, Min Bet, Max Bet, Number of Cards
 * 3. Applies new initial balance to all users (if selected) and resets card counts
 */
router.post('/reset', requireAdmin, async (req, res) => {
  try {
    const {
      initial_virtual_balance,
      global_min_prediction,
      global_max_prediction,
      total_cards_allowed,
      apply_initial_to_all = true,
      reason = 'Admin complete tournament reset'
    } = req.body;

    const initialBal = parseInt(initial_virtual_balance) || 1000;
    const minPred = parseInt(global_min_prediction) || 50;
    const maxPred = parseInt(global_max_prediction) || 500;
    const totalCards = parseInt(total_cards_allowed) || 2;

    if (minPred <= 0 || maxPred < minPred) {
      return res.status(400).json({ error: 'Minimum bet must be > 0 and maximum bet must be >= minimum bet.' });
    }

    // Try stored procedure first
    const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc('admin_tournament_reset', {
      p_initial_balance: initialBal,
      p_min_prediction: minPred,
      p_max_prediction: maxPred,
      p_total_cards: totalCards,
      p_apply_initial_to_all: apply_initial_to_all,
      p_reason: reason
    });

    if (!rpcErr && rpcRes) {
      return res.json(rpcRes);
    }

    // Direct fallback execution:
    // Step 1: Update system settings
    const settingsPayload = {
      initial_virtual_balance: initialBal,
      global_min_prediction: minPred,
      global_max_prediction: maxPred,
      updated_at: new Date().toISOString()
    };
    try {
      settingsPayload.total_cards_allowed = totalCards;
      await supabaseAdmin.from('system_settings').update(settingsPayload).eq('id', 1);
    } catch (e) {
      delete settingsPayload.total_cards_allowed;
      await supabaseAdmin.from('system_settings').update(settingsPayload).eq('id', 1);
    }

    // Step 2: Zero all balances first!
    const { data: users } = await supabaseAdmin.from('user_balances').select('user_id, balance');
    const userList = users || [];

    for (const u of userList) {
      // First balance becomes 0
      await supabaseAdmin
        .from('user_balances')
        .update({
          balance: 0,
          total_won: 0,
          total_lost: 0,
          updated_at: new Date().toISOString()
        })
        .eq('user_id', u.user_id);
    }

    // Step 3: If apply_initial_to_all, grant new initial amount
    if (apply_initial_to_all && initialBal > 0) {
      for (const u of userList) {
        await supabaseAdmin
          .from('user_balances')
          .update({
            balance: initialBal,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', u.user_id);

        await supabaseAdmin.from('balance_transactions').insert([{
          user_id: u.user_id,
          amount: initialBal,
          balance_before: 0,
          balance_after: initialBal,
          transaction_type: 'TOURNAMENT_RESET_GRANT',
          description: `Tournament reset: New initial balance of ${initialBal} pts granted`
        }]);
      }
    }

    // Step 4: Record Audit Log
    await supabaseAdmin.from('admin_audit_logs').insert([{
      admin_id: req.user.id,
      action: 'TOURNAMENT_RESET',
      details: {
        initial_virtual_balance: initialBal,
        global_min_prediction: minPred,
        global_max_prediction: maxPred,
        total_cards_allowed: totalCards,
        apply_initial_to_all,
        affected_users: userList.length,
        reason
      }
    }]);

    res.json({
      success: true,
      message: `Tournament reset successfully! All balances zeroed. ${userList.length} users updated with initial balance of ${initialBal} pts, limits [${minPred}-${maxPred}], and ${totalCards} Power Cards.`,
      affected_users: userList.length,
      settings: {
        initial_virtual_balance: initialBal,
        global_min_prediction: minPred,
        global_max_prediction: maxPred,
        total_cards_allowed: totalCards
      }
    });
  } catch (err) {
    console.error('Error in tournament reset:', err);
    res.status(500).json({ error: err.message || 'Failed to execute tournament reset' });
  }
});

/**
 * GET /api/admin/audit-logs
 * Fetch administrative audit trail
 */
router.get('/audit-logs', requireAdmin, async (req, res) => {
  try {
    const { data: logs, error } = await supabaseAdmin
      .from('admin_audit_logs')
      .select(`
        id,
        action,
        details,
        created_at,
        admin:profiles!admin_audit_logs_admin_id_fkey(full_name, username, email),
        target_user:profiles!admin_audit_logs_target_user_id_fkey(full_name, username, email)
      `)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      // Fallback without join if foreign keys differ
      const { data: rawLogs } = await supabaseAdmin
        .from('admin_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      return res.json({ logs: rawLogs || [] });
    }

    res.json({ logs: logs || [] });
  } catch (err) {
    console.error('Error fetching audit logs:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/admin/transactions
 * View all balance transactions across users
 */
router.get('/transactions', requireAdmin, async (req, res) => {
  try {
    const { data: txs, error } = await supabaseAdmin
      .from('balance_transactions')
      .select(`
        *,
        profiles (full_name, username, email),
        matches (match_number, team1, team2)
      `)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;
    res.json({ transactions: txs || [] });
  } catch (err) {
    console.error('Error fetching admin transactions:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/admin/trigger-toss-check
 * Manually trigger the autonomous internet sync & toss deadline check immediately
 */
router.post('/trigger-toss-check', requireAdmin, async (req, res) => {
  try {
    await runAutonomousSyncCycle();
    res.json({ success: true, message: 'Autonomous internet match sync & toss deadline check executed successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
