import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { getTeamData, formatPoints } from '../utils/teams';
import { formatToISTDate, formatToISTTime } from '../utils/time';
import {
  Clock,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Coins,
  RefreshCw
} from 'lucide-react';

export const AdminPredictionManagement = () => {
  const [predictions, setPredictions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const fetchAllPredictions = async () => {
    try {
      const { data, error } = await supabase
        .from('predictions')
        .select(`
          *,
          user:profiles(*),
          match:matches(*)
        `)
        .order('created_at', { ascending: false });

      if (data) setPredictions(data);
    } catch (err) {
      console.error('Error fetching admin predictions:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllPredictions();
  }, []);

  const filteredPredictions = predictions.filter((p) => {
    if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;

    const q = search.toLowerCase().trim();
    if (!q) return true;

    return (
      p.user?.full_name?.toLowerCase().includes(q) ||
      p.user?.username?.toLowerCase().includes(q) ||
      p.user?.email?.toLowerCase().includes(q) ||
      p.match?.team_a?.toLowerCase().includes(q) ||
      p.match?.team_b?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-xs font-semibold text-purple-400 mb-2">
          <Clock className="w-3.5 h-3.5" />
          <span>Prediction Ledger</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight font-display">
          ALL USER PREDICTIONS ({predictions.length})
        </h1>
        <p className="text-slate-400 text-sm mt-1">
          Monitor all predictions placed across users, investigate stakes, and inspect missed toss deductions
        </p>
      </div>

      {/* Filters and Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2 p-1 rounded-2xl bg-slate-900/90 border border-slate-800 overflow-x-auto">
          {['ALL', 'PENDING', 'WON', 'LOST', 'MISSED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                statusFilter === st
                  ? 'bg-amber-500 text-black shadow-md shadow-amber-500/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by user or match..."
            className="w-full bg-slate-900/90 border border-slate-800 rounded-xl pl-10 pr-4 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Predictions Table */}
      <div className="rounded-3xl bg-slate-900/80 border border-slate-800 overflow-hidden shadow-xl">
        {loading ? (
          <div className="p-12 text-center text-slate-500 text-sm">Loading predictions...</div>
        ) : filteredPredictions.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">No predictions matched.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/60 text-slate-400 uppercase text-xs font-bold border-b border-slate-800 tracking-wider">
                <tr>
                  <th className="px-6 py-4">Predictor</th>
                  <th className="px-6 py-4">Match</th>
                  <th className="px-6 py-4">Team Pick</th>
                  <th className="px-6 py-4">Stake</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Result (Payout)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredPredictions.map((p) => {
                  const team = getTeamData(p.predicted_team);
                  const isWon = p.status === 'WON';
                  const isLost = p.status === 'LOST';
                  const isMissed = p.status === 'MISSED';

                  return (
                    <tr key={p.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-bold text-white">{p.user?.full_name || 'Anonymous'}</div>
                        <div className="text-xs text-slate-500">@{p.user?.username}</div>
                      </td>

                      <td className="px-6 py-4">
                        <div className="text-xs font-bold text-white">
                          {p.match?.team_a} vs {p.match?.team_b}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatToISTDate(p.created_at)} {formatToISTTime(p.created_at)}
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <span
                          className="px-2.5 py-1 rounded text-xs font-bold"
                          style={{
                            backgroundColor: `${team.color}20`,
                            color: team.color,
                            border: `1px solid ${team.color}40`
                          }}
                        >
                          {p.predicted_team}
                        </span>
                      </td>

                      <td className="px-6 py-4 font-bold text-white font-display">
                        {p.predicted_amount} pts
                      </td>

                      <td className="px-6 py-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            isWon
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : isLost
                              ? 'bg-red-500/20 text-red-400'
                              : isMissed
                              ? 'bg-amber-500/20 text-amber-400'
                              : 'bg-blue-500/20 text-blue-400'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>

                      <td className="px-6 py-4 text-right font-bold">
                        {isWon && (
                          <span className="text-emerald-400 font-display">
                            +{p.payout_amount} pts
                          </span>
                        )}
                        {isLost && (
                          <span className="text-red-400 font-display">
                            -{p.predicted_amount} pts
                          </span>
                        )}
                        {isMissed && (
                          <span className="text-amber-400 font-display">
                            -{p.predicted_amount} pts (auto)
                          </span>
                        )}
                        {p.status === 'PENDING' && (
                          <span className="text-slate-500 text-xs italic">Pending</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
