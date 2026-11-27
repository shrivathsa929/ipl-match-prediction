import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { formatPoints } from '../utils/teams';
import { formatToISTDate, formatToISTTime } from '../utils/time';
import {
  User,
  Mail,
  Shield,
  Coins,
  Trophy,
  History,
  TrendingDown,
  TrendingUp,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  RefreshCw,
  LogOut
} from 'lucide-react';

export const ProfilePage = () => {
  const { user, profile, isAdmin, balance, balanceStats, logout, refreshBalance } = useAuth();

  const [transactions, setTransactions] = useState([]);
  const [loadingTx, setLoadingTx] = useState(true);
  const [adminSecret, setAdminSecret] = useState('');
  const [adminMessage, setAdminMessage] = useState(null);
  const [adminError, setAdminError] = useState(null);
  const [claiming, setClaiming] = useState(false);

  useEffect(() => {
    const fetchTransactions = async () => {
      if (!user) return;
      try {
        const { data, error } = await supabase
          .from('balance_transactions')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (data) {
          setTransactions(data);
        }
      } catch (err) {
        console.error('Error fetching transactions:', err);
      } finally {
        setLoadingTx(false);
      }
    };

    fetchTransactions();
  }, [user]);

  const handleClaimAdmin = async (e) => {
    e.preventDefault();
    setAdminMessage(null);
    setAdminError(null);

    if (!adminSecret.trim()) {
      setAdminError('Please enter the administrator passphrase.');
      return;
    }

    try {
      setClaiming(true);
      // Call RPC or backend endpoint
      const { data, error } = await supabase.rpc('admin_claim_role', {
        p_secret: adminSecret.trim()
      });

      if (error) throw error;

      if (data && data.success) {
        setAdminMessage('Admin role granted successfully! Please refresh.');
        await refreshBalance();
        window.location.reload();
      } else {
        setAdminError(data?.error || 'Invalid administrator secret code.');
      }
    } catch (err) {
      console.error('Admin claim error:', err);
      setAdminError(err.message || 'Failed to claim administrator privileges.');
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-xs font-semibold text-amber-400 mb-2">
          <User className="w-3.5 h-3.5" />
          <span>Predictor Profile & Ledger</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight font-display">
          ACCOUNT PROFILE
        </h1>
        <p className="text-slate-400 text-sm mt-1">
          Manage your arena identity, examine balance logs, and inspect account stats
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* User Card */}
        <div className="space-y-6">
          <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 backdrop-blur-xl relative overflow-hidden">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center font-extrabold text-2xl text-black shadow-lg shadow-amber-500/20 mb-4">
              {profile?.full_name?.charAt(0) || user?.email?.charAt(0) || 'U'}
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-white font-display">
                  {profile?.full_name || 'Arena Predictor'}
                </h2>
                {isAdmin && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-extrabold uppercase tracking-wider">
                    Admin
                  </span>
                )}
              </div>
              <p className="text-xs text-amber-400 font-medium">@{profile?.username}</p>
              <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-1">
                <Mail className="w-3.5 h-3.5" />
                <span>{user?.email}</span>
              </p>
            </div>

            <div className="mt-6 pt-6 border-t border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Account Type:</span>
                <span className="font-semibold text-white">
                  {isAdmin ? 'System Administrator' : 'Standard Predictor'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Joined:</span>
                <span className="font-semibold text-white">
                  {formatToISTDate(profile?.created_at || user?.created_at)}
                </span>
              </div>
            </div>

            <button
              onClick={logout}
              className="w-full mt-6 py-2.5 px-4 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 text-xs font-bold flex items-center justify-center gap-2 transition-all"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>

          {/* Admin Role Claim Card */}
          {!isAdmin && (
            <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800 backdrop-blur-xl">
              <div className="flex items-center gap-2.5 mb-3">
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
                  <KeyRound className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-white font-display">
                  CLAIM ADMINISTRATOR ACCESS
                </h3>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed mb-4">
                Have the administrator deployment passphrase? Enter it below to unlock the command portal.
              </p>

              {adminMessage && (
                <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{adminMessage}</span>
                </div>
              )}

              {adminError && (
                <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{adminError}</span>
                </div>
              )}

              <form onSubmit={handleClaimAdmin} className="space-y-3">
                <input
                  type="password"
                  value={adminSecret}
                  onChange={(e) => setAdminSecret(e.target.value)}
                  placeholder="Enter administrator master secret"
                  className="w-full bg-slate-950/60 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 transition-all outline-none"
                />
                <button
                  type="submit"
                  disabled={claiming}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition-all disabled:opacity-50"
                >
                  {claiming ? 'Verifying...' : 'Claim Admin Access'}
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Right 2 Columns: Points Stats & Full Balance Ledger */}
        <div className="lg:col-span-2 space-y-6">
          {/* Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Current Balance
              </span>
              <div className="text-2xl font-extrabold text-amber-400 font-display mt-1">
                {formatPoints(balance)} <span className="text-xs text-slate-400">pts</span>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-slate-900/80 border border-emerald-500/30">
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Total Points Won</span>
              </span>
              <div className="text-2xl font-extrabold text-emerald-400 font-display mt-1">
                +{formatPoints(balanceStats.total_won)} <span className="text-xs text-slate-400">pts</span>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-slate-900/80 border border-red-500/30">
              <span className="text-xs font-bold text-red-400 uppercase tracking-wider flex items-center gap-1">
                <TrendingDown className="w-3.5 h-3.5" />
                <span>Total Points Lost</span>
              </span>
              <div className="text-2xl font-extrabold text-red-400 font-display mt-1">
                -{formatPoints(balanceStats.total_lost)} <span className="text-xs text-slate-400">pts</span>
              </div>
            </div>
          </div>

          {/* Balance Transactions History */}
          <div className="rounded-3xl bg-slate-900/80 border border-slate-800 overflow-hidden shadow-xl">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-white text-base font-display">
                  POINTS TRANSACTION LEDGER
                </h3>
              </div>
              <span className="text-xs text-slate-500">
                {transactions.length} entries recorded
              </span>
            </div>

            {loadingTx ? (
              <div className="p-8 text-center text-slate-500 text-sm">Loading ledger...</div>
            ) : transactions.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-sm">
                No transactions recorded for this account.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80 max-h-[500px] overflow-y-auto">
                {transactions.map((tx) => {
                  const isPositive = tx.amount > 0;
                  return (
                    <div
                      key={tx.id}
                      className="p-4 flex items-center justify-between gap-4 hover:bg-slate-800/30 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="text-sm font-semibold text-white">
                          {tx.description || tx.transaction_type}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                            {tx.transaction_type}
                          </span>
                          <span>•</span>
                          <span>
                            {formatToISTDate(tx.created_at)} at {formatToISTTime(tx.created_at)}
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <div
                          className={`text-sm font-bold ${
                            isPositive ? 'text-emerald-400' : 'text-slate-300'
                          }`}
                        >
                          {isPositive ? `+${tx.amount}` : tx.amount} pts
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          New Balance: {tx.balance_after} pts
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
