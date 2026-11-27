import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { formatPoints } from '../utils/teams';
import { formatToISTDate, formatToISTTime } from '../utils/time';
import {
  Coins,
  Users,
  Sliders,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Search,
  RefreshCw,
  Trash2,
  Send,
  SlidersHorizontal,
  History,
  Lock,
  Zap,
  RotateCcw,
  Sparkles,
  X
} from 'lucide-react';

export const AdminBalanceManagement = () => {
  const [users, setUsers] = useState([]);
  const [settings, setSettings] = useState({
    default_initial_balance: 1000,
    default_min_prediction: 50,
    default_max_prediction: 500,
    total_cards_allowed: 2,
    predictions_globally_enabled: true
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusMsg, setStatusMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Modal / Action states
  const [selectedUser, setSelectedUser] = useState(null);
  const [newBalanceInput, setNewBalanceInput] = useState('');
  const [commonBalanceInput, setCommonBalanceInput] = useState('');
  const [initialBalanceInput, setInitialBalanceInput] = useState(1000);
  const [minPredInput, setMinPredInput] = useState(50);
  const [maxPredInput, setMaxPredInput] = useState(500);
  const [totalCardsInput, setTotalCardsInput] = useState(2);
  const [globallyEnabled, setGloballyEnabled] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  // Tournament Reset Modal States
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetInitialInput, setResetInitialInput] = useState(1000);
  const [resetMinBetInput, setResetMinBetInput] = useState(50);
  const [resetMaxBetInput, setResetMaxBetInput] = useState(500);
  const [resetCardsInput, setResetCardsInput] = useState(2);
  const [resetApplyToAll, setResetApplyToAll] = useState(true);

  const fetchUsersAndSettings = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      // 1. Fetch settings from API
      try {
        const settsRes = await fetch('/api/admin/settings', { headers });
        if (settsRes.ok) {
          const sData = await settsRes.json();
          if (sData.settings) {
            const s = sData.settings;
            setSettings({
              default_initial_balance: s.initial_virtual_balance ?? 1000,
              default_min_prediction: s.global_min_prediction ?? 50,
              default_max_prediction: s.global_max_prediction ?? 500,
              total_cards_allowed: s.total_cards_allowed ?? 2,
              predictions_globally_enabled: true
            });
            setInitialBalanceInput(s.initial_virtual_balance ?? 1000);
            setMinPredInput(s.global_min_prediction ?? 50);
            setMaxPredInput(s.global_max_prediction ?? 500);
            setTotalCardsInput(s.total_cards_allowed ?? 2);
            setResetInitialInput(s.initial_virtual_balance ?? 1000);
            setResetMinBetInput(s.global_min_prediction ?? 50);
            setResetMaxBetInput(s.global_max_prediction ?? 500);
            setResetCardsInput(s.total_cards_allowed ?? 2);
          }
        }
      } catch (e) {
        console.warn('API settings fetch fallback');
      }

      // 2. Fetch profiles with balances
      const { data: profilesData } = await supabase
        .from('profiles')
        .select(`
          *,
          balance:user_balances(*)
        `)
        .order('created_at', { ascending: false });

      if (profilesData) {
        setUsers(profilesData);
      }
    } catch (err) {
      console.error('Error fetching users and settings:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsersAndSettings();
  }, []);

  const handleUpdateSettings = async (e) => {
    e.preventDefault();
    setActionLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          initial_virtual_balance: parseInt(initialBalanceInput, 10),
          global_min_prediction: parseInt(minPredInput, 10),
          global_max_prediction: parseInt(maxPredInput, 10),
          total_cards_allowed: parseInt(totalCardsInput, 10)
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update settings');

      setStatusMsg('System settings, bet limits, and Power Card limits updated successfully.');
      fetchUsersAndSettings();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update system settings.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSetIndividualBalance = async (e) => {
    e.preventDefault();
    if (!selectedUser) return;
    setActionLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);

    const amount = parseInt(newBalanceInput, 10);
    if (isNaN(amount) || amount < 0) {
      setErrorMsg('Balance must be a non-negative integer.');
      setActionLoading(false);
      return;
    }

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      const res = await fetch('/api/admin/balance/set', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          user_id: selectedUser.id,
          new_balance: amount,
          reason: 'Admin adjusted balance'
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update balance');

      setStatusMsg(`Updated balance for ${selectedUser.username} to ${amount} pts.`);
      setSelectedUser(null);
      setNewBalanceInput('');
      fetchUsersAndSettings();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update user balance.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSetCommonBalance = async (e) => {
    e.preventDefault();
    const amount = parseInt(commonBalanceInput, 10);
    if (isNaN(amount) || amount < 0) {
      setErrorMsg('Common balance must be a non-negative integer.');
      return;
    }

    if (!window.confirm(`Are you sure you want to set ALL users' balances to ${amount} pts?`)) {
      return;
    }

    setActionLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      const res = await fetch('/api/admin/balance/set-common', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          common_balance: amount,
          reason: 'Common balance set by admin'
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to set common balance');

      setStatusMsg(`Successfully set common balance of ${amount} pts for all registered users.`);
      setCommonBalanceInput('');
      fetchUsersAndSettings();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to set common balance.');
    } finally {
      setActionLoading(false);
    }
  };

  // Complete Tournament Reset Handler
  const handleTournamentReset = async (e) => {
    e.preventDefault();
    setActionLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      const res = await fetch('/api/admin/reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          initial_virtual_balance: parseInt(resetInitialInput, 10),
          global_min_prediction: parseInt(resetMinBetInput, 10),
          global_max_prediction: parseInt(resetMaxBetInput, 10),
          total_cards_allowed: parseInt(resetCardsInput, 10),
          apply_initial_to_all: resetApplyToAll,
          reason: 'Admin complete tournament reset'
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reset tournament');

      setStatusMsg(data.message || 'Tournament reset successfully! Balances zeroed and reconfigured.');
      setResetModalOpen(false);
      fetchUsersAndSettings();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to reset tournament.');
    } finally {
      setActionLoading(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      u.full_name?.toLowerCase().includes(q) ||
      u.username?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-xs font-semibold text-amber-400 mb-2">
          <Coins className="w-3.5 h-3.5" />
          <span>Economy & Limits Control</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight font-display">
          BALANCE & RULES MANAGEMENT
        </h1>
        <p className="text-slate-400 text-xs sm:text-sm mt-1">
          Configure initial points, min/max bets, Power Cards limit, or execute a complete tournament reset
        </p>
      </div>

      {/* Status Banners */}
      {statusMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Top 2 Action Panels: Global Prediction Limits & Bulk Balance Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Panel 1: Global Prediction Settings & Cards */}
        <div className="p-5 sm:p-6 rounded-3xl bg-slate-900/80 border border-slate-800 backdrop-blur-xl">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white font-display">
                PREDICTION & POWER CARDS RULES
              </h2>
              <span className="text-[11px] text-slate-400">Active season parameters</span>
            </div>
          </div>

          <form onSubmit={handleUpdateSettings} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
                  Min Bet (pts)
                </label>
                <input
                  type="number"
                  min="1"
                  value={minPredInput}
                  onChange={(e) => setMinPredInput(e.target.value)}
                  className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
                  Max Bet (pts)
                </label>
                <input
                  type="number"
                  min="1"
                  value={maxPredInput}
                  onChange={(e) => setMaxPredInput(e.target.value)}
                  className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1">
                  Initial Balance (pts)
                </label>
                <input
                  type="number"
                  min="0"
                  value={initialBalanceInput}
                  onChange={(e) => setInitialBalanceInput(e.target.value)}
                  className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-purple-300 uppercase tracking-wider mb-1 flex items-center gap-1">
                  <Zap className="w-3 h-3 text-purple-400" />
                  <span>Cards Allowed</span>
                </label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={totalCardsInput}
                  onChange={(e) => setTotalCardsInput(e.target.value)}
                  className="w-full bg-slate-950/60 border border-purple-500/40 rounded-xl px-3 py-2 text-xs text-purple-200 outline-none focus:border-purple-400 font-bold"
                />
              </div>
            </div>

            <p className="text-[10px] text-slate-400">
              Users can use up to <strong>{totalCardsInput} Power Cards</strong> per season. Card win doubles balance; loss deducts half balance.
            </p>

            <button
              type="submit"
              disabled={actionLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition-all shadow-md shadow-amber-500/20 disabled:opacity-50"
            >
              Save Prediction & Card Settings
            </button>
          </form>
        </div>

        {/* Panel 2: Bulk Actions & Tournament Reset */}
        <div className="p-5 sm:p-6 rounded-3xl bg-slate-900/80 border border-slate-800 backdrop-blur-xl flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center gap-2.5 mb-3">
              <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white font-display">
                  BULK BALANCE ACTIONS
                </h2>
                <span className="text-[11px] text-slate-400">Apply to all registered predictors</span>
              </div>
            </div>

            {/* Set Common Balance */}
            <form onSubmit={handleSetCommonBalance} className="space-y-2 mb-4">
              <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                Set Common Balance For All Users
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min="0"
                  value={commonBalanceInput}
                  onChange={(e) => setCommonBalanceInput(e.target.value)}
                  placeholder="e.g. 1000 pts"
                  className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  disabled={actionLoading || !commonBalanceInput}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold text-xs whitespace-nowrap transition-all disabled:opacity-50"
                >
                  Apply All
                </button>
              </div>
            </form>
          </div>

          {/* 🔥 COMPLETE TOURNAMENT RESET HERO BUTTON */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-red-950/50 via-slate-900 to-amber-950/30 border-2 border-red-500/40 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-red-500/20 text-red-400">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-black text-red-300 uppercase tracking-wider">
                    COMPLETE TOURNAMENT RESET
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    Zeros balances and reconfigures all tournament parameters
                  </p>
                </div>
              </div>
            </div>

            <p className="text-[10px] text-slate-300 leading-snug">
              Resets all user balances to 0, then lets you re-enter initial points, min/max bets, and allowed cards.
            </p>

            <button
              type="button"
              onClick={() => setResetModalOpen(true)}
              disabled={actionLoading}
              className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-red-600/20 transition-all flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Zero Balances & Reset Tournament</span>
            </button>
          </div>
        </div>
      </div>

      {/* User Search & Balance Table */}
      <div className="rounded-3xl bg-slate-900/80 border border-slate-800 overflow-hidden shadow-xl">
        <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-400" />
            <h3 className="font-bold text-white text-sm sm:text-base font-display">
              REGISTERED USERS & BALANCES ({users.length})
            </h3>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user or email..."
              className="w-full bg-slate-950/60 border border-slate-800 rounded-xl pl-10 pr-4 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-500 text-xs">Loading users list...</div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-6 text-center text-slate-500 text-xs">No users matched.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800 tracking-wider">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Balance</th>
                  <th className="px-4 py-3">Won</th>
                  <th className="px-4 py-3">Lost</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredUsers.map((u) => {
                  const bal = u.balance?.balance ?? 0;
                  const won = u.balance?.total_won ?? 0;
                  const lost = u.balance?.total_lost ?? 0;

                  return (
                    <tr key={u.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-bold text-white text-xs">{u.full_name}</div>
                        <div className="text-[10px] text-slate-500">@{u.username}</div>
                      </td>

                      <td className="px-4 py-3 font-bold text-amber-400 font-display text-sm">
                        {formatPoints(bal)} pts
                      </td>

                      <td className="px-4 py-3 text-[11px] text-emerald-400 font-semibold">
                        +{formatPoints(won)}
                      </td>

                      <td className="px-4 py-3 text-[11px] text-red-400 font-semibold">
                        -{formatPoints(lost)}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => {
                            setSelectedUser(u);
                            setNewBalanceInput(bal.toString());
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-black text-amber-400 text-[10px] font-bold transition-all"
                        >
                          Set Bal
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal for setting individual balance */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="max-w-sm w-full rounded-3xl bg-slate-900 border border-slate-800 p-5 shadow-2xl">
            <h3 className="text-base font-bold text-white font-display mb-1">
              SET USER BALANCE
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Updating points for <strong className="text-white">{selectedUser.full_name} (@{selectedUser.username})</strong>
            </p>

            <form onSubmit={handleSetIndividualBalance} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  New Balance (Points)
                </label>
                <input
                  type="number"
                  min="0"
                  value={newBalanceInput}
                  onChange={(e) => setNewBalanceInput(e.target.value)}
                  placeholder="Enter balance"
                  required
                  className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition-all disabled:opacity-50"
                >
                  {actionLoading ? 'Updating...' : 'Save Balance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================
          🔥 COMPLETE TOURNAMENT RESET MODAL (ZERO & RECONFIGURE)
          ========================================================= */}
      {resetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="max-w-md w-full rounded-3xl bg-slate-900 border-2 border-red-500/40 p-6 shadow-2xl space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2 text-red-400 font-bold">
                <RotateCcw className="w-5 h-5" />
                <h3 className="text-base font-black text-white font-display uppercase tracking-wider">
                  RESET TOURNAMENT & BALANCES
                </h3>
              </div>
              <button
                onClick={() => setResetModalOpen(false)}
                className="p-1 rounded-full text-slate-400 hover:text-white bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Warning Message */}
            <div className="p-3.5 rounded-2xl bg-red-950/40 border border-red-500/30 text-xs text-red-300 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-red-400">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Notice: All Balances Will Become 0</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Executing reset will wipe all current user balances to 0 pts. Re-enter the new tournament parameters below to re-initialize the game:
              </p>
            </div>

            {/* Configuration Form */}
            <form onSubmit={handleTournamentReset} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                {/* 1. Initial points */}
                <div>
                  <label className="block text-[10px] font-black text-slate-300 uppercase tracking-wider mb-1">
                    Initial Balance (pts)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={resetInitialInput}
                    onChange={(e) => setResetInitialInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400 font-bold"
                  />
                </div>

                {/* 2. Number of Cards */}
                <div>
                  <label className="block text-[10px] font-black text-purple-300 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <Zap className="w-3 h-3 text-purple-400" />
                    <span>Cards Per User</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    required
                    value={resetCardsInput}
                    onChange={(e) => setResetCardsInput(e.target.value)}
                    className="w-full bg-slate-950 border border-purple-500/50 rounded-xl px-3 py-2 text-xs text-purple-200 outline-none focus:border-purple-400 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {/* 3. Min Bet */}
                <div>
                  <label className="block text-[10px] font-black text-slate-300 uppercase tracking-wider mb-1">
                    Minimum Bet (pts)
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={resetMinBetInput}
                    onChange={(e) => setResetMinBetInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400 font-bold"
                  />
                </div>

                {/* 4. Max Bet */}
                <div>
                  <label className="block text-[10px] font-black text-slate-300 uppercase tracking-wider mb-1">
                    Maximum Bet (pts)
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={resetMaxBetInput}
                    onChange={(e) => setResetMaxBetInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-400 font-bold"
                  />
                </div>
              </div>

              {/* 5. Apply Initial to all checkbox */}
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-2">
                <input
                  type="checkbox"
                  id="applyInitialCheck"
                  checked={resetApplyInitialToAll}
                  onChange={(e) => setResetApplyToAll(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 rounded"
                />
                <label htmlFor="applyInitialCheck" className="text-[11px] text-slate-300 cursor-pointer">
                  Grant new initial balance ({resetInitialInput} pts) to all existing users after zeroing
                </label>
              </div>

              {/* Actions */}
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-red-600 via-rose-600 to-orange-600 hover:from-red-500 hover:to-orange-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-red-500/25 transition-all disabled:opacity-50"
                >
                  {actionLoading ? 'Zeroing & Resetting...' : 'Confirm Reset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminBalanceManagement;
