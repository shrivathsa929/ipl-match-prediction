import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { formatPoints, getTeamData } from '../utils/teams';
import { formatToISTDate, formatToISTTime } from '../utils/time';
import {
  History,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Filter,
  Trophy,
  Flame,
  ArrowUpRight,
  ArrowDownRight,
  Coins
} from 'lucide-react';

export const PredictionHistoryPage = () => {
  const { user } = useAuth();

  const [predictions, setPredictions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL'); // 'ALL' | 'WON' | 'LOST' | 'MISSED' | 'PENDING'

  useEffect(() => {
    const fetchHistory = async () => {
      if (!user) return;
      try {
        const { data, error } = await supabase
          .from('predictions')
          .select(`
            *,
            match:matches(*)
          `)
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });

        if (data) {
          setPredictions(data);
        }
      } catch (err) {
        console.error('Error fetching prediction history:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchHistory();
  }, [user]);

  const filteredPredictions = predictions.filter((p) => {
    if (filter === 'ALL') return true;
    return p.status === filter;
  });

  const wonCount = predictions.filter((p) => p.status === 'WON').length;
  const lostCount = predictions.filter((p) => p.status === 'LOST').length;
  const missedCount = predictions.filter((p) => p.status === 'MISSED').length;

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-xs font-semibold text-amber-400 mb-2">
          <History className="w-3.5 h-3.5" />
          <span>Prediction Ledger</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight font-display">
          YOUR PREDICTION LOGS
        </h1>
        <p className="text-slate-400 text-sm mt-1">
          Review your submitted predictions, outcomes, rewards, and automatic missed-toss deductions
        </p>
      </div>

      {/* Summary Chips */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <span className="text-xs text-slate-400 font-semibold uppercase">Total Predictions</span>
          <div className="text-2xl font-extrabold text-white font-display mt-1">
            {predictions.length}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-emerald-500/30">
          <span className="text-xs text-emerald-400 font-semibold uppercase">Wins</span>
          <div className="text-2xl font-extrabold text-emerald-400 font-display mt-1">
            {wonCount}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-red-500/30">
          <span className="text-xs text-red-400 font-semibold uppercase">Losses</span>
          <div className="text-2xl font-extrabold text-red-400 font-display mt-1">
            {lostCount}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-amber-500/30">
          <span className="text-xs text-amber-400 font-semibold uppercase">Missed Tosses</span>
          <div className="text-2xl font-extrabold text-amber-400 font-display mt-1">
            {missedCount}
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 p-1 rounded-2xl bg-slate-900/90 border border-slate-800 w-full sm:w-auto overflow-x-auto">
        {[
          { id: 'ALL', label: 'All Logs' },
          { id: 'PENDING', label: 'Pending' },
          { id: 'WON', label: 'Won' },
          { id: 'LOST', label: 'Lost' },
          { id: 'MISSED', label: 'Missed (Auto-Deducted)' }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              filter === tab.id
                ? 'bg-amber-500 text-black shadow-md shadow-amber-500/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Table / Cards */}
      {loading ? (
        <div className="p-12 text-center text-slate-500">Loading prediction history...</div>
      ) : filteredPredictions.length === 0 ? (
        <div className="p-12 rounded-3xl bg-slate-900/60 border border-slate-800 text-center">
          <History className="w-12 h-12 text-slate-600 mx-auto mb-3" />
          <h3 className="text-lg font-bold text-white mb-1">No Logs Found</h3>
          <p className="text-slate-400 text-sm">
            No predictions recorded under the "{filter}" category.
          </p>
        </div>
      ) : (
        <div className="rounded-3xl bg-slate-900/80 border border-slate-800 overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/60 text-slate-400 uppercase text-xs font-bold border-b border-slate-800 tracking-wider">
                <tr>
                  <th className="px-6 py-4">Match & Pick</th>
                  <th className="px-6 py-4">Status & Type</th>
                  <th className="px-6 py-4">Submitted (IST)</th>
                  <th className="px-6 py-4">Points Stake</th>
                  <th className="px-6 py-4 text-right">Result / Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredPredictions.map((p) => {
                  const team = getTeamData(p.predicted_team);
                  const isWon = p.status === 'WON';
                  const isLost = p.status === 'LOST';
                  const isMissed = p.status === 'MISSED';
                  const isPending = p.status === 'PENDING';
                  const isCard = p.is_card === true || p.points === 0 || p.predicted_amount === 0;

                  return (
                    <tr key={p.id} className="hover:bg-slate-800/30 transition-colors">
                      {/* Match & Pick */}
                      <td className="px-6 py-4">
                        <div className="font-bold text-white text-base">
                          {p.match?.team_a || p.match?.team1} vs {p.match?.team_b || p.match?.team2}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          {isMissed ? (
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-red-500/20 text-red-300 border border-red-500/40">
                              Bet is not placed
                            </span>
                          ) : (
                            <span
                              className="px-2 py-0.5 rounded text-xs font-bold"
                              style={{
                                backgroundColor: `${team.color}20`,
                                color: team.color,
                                border: `1px solid ${team.color}40`
                              }}
                            >
                              Pick: {p.predicted_team}
                            </span>
                          )}
                          {isCard && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px] font-black border border-purple-500/30">
                              🃏 POWER CARD
                            </span>
                          )}
                          <span className="text-xs text-slate-500">
                            • {p.match?.venue || 'IPL Stadium'}
                          </span>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-6 py-4">
                        {isWon && (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>WON</span>
                          </div>
                        )}
                        {isLost && (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-bold">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>LOST</span>
                          </div>
                        )}
                        {isMissed && (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-bold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>BET NOT PLACED</span>
                          </div>
                        )}
                        {isPending && (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-bold">
                            <Clock className="w-3.5 h-3.5" />
                            <span>PENDING</span>
                          </div>
                        )}
                        <div className="text-[11px] text-slate-500 mt-1">
                          {isMissed ? 'Min bet penalty deducted' : isCard ? 'Power Card Entry' : 'User Submitted'}
                        </div>
                      </td>

                      {/* Submitted Time */}
                      <td className="px-6 py-4 text-xs text-slate-400">
                        <div>{formatToISTDate(p.created_at || p.submitted_at)}</div>
                        <div className="text-slate-500 font-medium">
                          {formatToISTTime(p.created_at || p.submitted_at)}
                        </div>
                      </td>

                      {/* Stake */}
                      <td className="px-6 py-4 font-bold text-white">
                        {isCard ? (
                          <span className="text-purple-300 font-black flex items-center gap-1">
                            <span>🃏 Card</span>
                            <span className="text-[10px] text-slate-400">(0 pts upfront)</span>
                          </span>
                        ) : (
                          <span>{formatPoints(p.predicted_amount || p.points)} pts</span>
                        )}
                      </td>

                      {/* Result */}
                      <td className="px-6 py-4 text-right">
                        {isWon && (
                          <div>
                            <span className="text-base font-extrabold text-emerald-400 flex items-center justify-end gap-1">
                              {isCard ? 'Doubled (2x Balance)' : `+${formatPoints(p.payout_amount)} pts`}
                            </span>
                            <span className="text-xs text-emerald-500/80">
                              {isCard ? 'Balance doubled!' : 'Credited to balance'}
                            </span>
                          </div>
                        )}
                        {isLost && (
                          <div>
                            <span className="text-base font-extrabold text-red-400 flex items-center justify-end gap-1">
                              {isCard ? 'Deducted 50% Balance' : `-${formatPoints(p.predicted_amount || p.points)} pts`}
                            </span>
                            <span className="text-xs text-slate-500">
                              {isCard ? 'Half balance deducted' : 'Stake lost'}
                            </span>
                          </div>
                        )}
                        {isMissed && (
                          <div>
                            <span className="text-base font-extrabold text-red-400 flex items-center justify-end gap-1">
                              -{formatPoints(p.points || p.predicted_amount)} pts
                            </span>
                            <span className="text-xs text-red-400/80">Bet is not placed</span>
                          </div>
                        )}
                        {isPending && (
                          <span className="text-xs text-slate-400 italic">
                            {isCard ? 'Outcome: Double or -50%' : 'Awaiting match'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
