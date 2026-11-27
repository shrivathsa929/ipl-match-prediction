import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { formatPoints } from '../utils/teams';
import {
  Trophy,
  Medal,
  Crown,
  Flame,
  TrendingUp,
  Award,
  Users,
  RefreshCw,
  Share2,
  ChevronRight
} from 'lucide-react';
import ShareModal from '../components/ShareModal';

export function LeaderboardPage() {
  const { user, currentSeason } = useAuth();
  const [leaderboard, setLeaderboard] = useState([]);
  const [currentUserRank, setCurrentUserRank] = useState(null);
  const [totalPlayers, setTotalPlayers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [shareOpen, setShareOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const fetchLeaderboard = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      const res = await fetch('/api/leaderboard', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });

      if (res.ok) {
        const data = await res.json();
        let list = data.leaderboard || [];
        // Ensure tied ranks if balance is identical
        list.sort((a, b) => b.balance - a.balance);
        list.forEach((u, idx) => {
          if (idx > 0 && u.balance === list[idx - 1].balance) {
            u.rank = list[idx - 1].rank;
          } else if (!u.rank) {
            u.rank = idx + 1;
          }
        });

        setLeaderboard(list);
        if (data.current_user) {
          const myEntry = list.find((l) => l.id === user?.id);
          setCurrentUserRank(myEntry ? { ...data.current_user, rank: myEntry.rank } : data.current_user);
        } else {
          setCurrentUserRank(null);
        }
        setTotalPlayers(data.total_competitors || 0);
      }
    } catch (err) {
      console.error('Error fetching leaderboard:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchLeaderboard();
  }, [user]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchLeaderboard();
  };

  const top3 = leaderboard.slice(0, 3);
  const rank1 = top3[0];
  const rank2 = top3[1];
  const rank3 = top3[2];

  const getPodiumStyle = (rank) => {
    if (rank === 1) {
      return {
        badgeText: '1',
        badgeBg: 'bg-amber-400 text-black',
        podiumText: '🥇 1st',
        avatarBg: 'bg-amber-500/20 border-2 border-amber-400 text-amber-300 shadow-lg shadow-amber-500/20',
        pointsColor: 'text-amber-400',
        podiumBg: 'w-full h-24 rounded-t-xl bg-gradient-to-t from-amber-500/30 to-amber-500/10 border-t-2 border-amber-400 mt-2 flex items-center justify-center text-xs font-black text-amber-300',
        showCrown: true
      };
    }
    if (rank === 2) {
      return {
        badgeText: '2',
        badgeBg: 'bg-slate-300 text-black',
        podiumText: '🥈 2nd',
        avatarBg: 'bg-slate-800 border-2 border-slate-400 text-white',
        pointsColor: 'text-slate-300',
        podiumBg: 'w-full h-16 rounded-t-xl bg-slate-800/80 border-t-2 border-slate-400 mt-2 flex items-center justify-center text-xs font-bold text-slate-400',
        showCrown: false
      };
    }
    return {
      badgeText: String(rank || 3),
      badgeBg: 'bg-amber-700 text-white',
      podiumText: rank === 3 ? '🥉 3rd' : `🥉 #${rank}`,
      avatarBg: 'bg-slate-800 border-2 border-amber-700 text-white',
      pointsColor: 'text-amber-600',
      podiumBg: 'w-full h-12 rounded-t-xl bg-slate-800/60 border-t-2 border-amber-700 mt-2 flex items-center justify-center text-xs font-bold text-slate-400',
      showCrown: false
    };
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-[10px] font-bold text-amber-400 mb-1">
            <Trophy className="w-3 h-3" />
            <span>IPL {currentSeason || 2027} COMPETITION</span>
          </div>
          <h1 className="text-2xl font-black text-white font-display tracking-tight">
            LEADERBOARD
          </h1>
          <p className="text-xs text-slate-400">
            {totalPlayers} predictors competing for the crown
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShareOpen(true)}
            className="p-2 rounded-xl bg-slate-800 text-amber-400 hover:bg-slate-700 transition-all active:scale-95"
            title="Share & Challenge"
          >
            <Share2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 transition-all active:scale-95"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* User's Current Position Card */}
      {currentUserRank && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/20 via-orange-500/10 to-slate-900 border border-amber-500/40 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[10px] font-extrabold text-amber-400 uppercase tracking-wider flex items-center gap-1">
                <Crown className="w-3.5 h-3.5" />
                <span>YOUR CURRENT POSITION</span>
              </span>
              <div className="text-2xl font-extrabold text-white font-display flex items-baseline gap-2">
                <span>Rank #{currentUserRank.rank}</span>
                <span className="text-xs text-slate-400 font-normal">of {currentUserRank.total_competitors}</span>
              </div>
              <div className="text-xs text-amber-300 font-semibold">
                {currentUserRank.percentile} of all predictors
              </div>
            </div>

            <div className="text-right space-y-1">
              <div className="text-xl font-black text-amber-400 font-display">
                {formatPoints(currentUserRank.balance)} <span className="text-xs text-slate-400">pts</span>
              </div>
              <div className="text-[11px] text-emerald-400 font-semibold">
                +{formatPoints(currentUserRank.total_won)} pts won
              </div>
              <div className="text-[10px] text-slate-400">
                Win Rate: {currentUserRank.win_rate}%
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Podium for Top 3 */}
      {top3.length > 0 && (
        <div className="pt-4 pb-2">
          <div className="flex items-end justify-center gap-3">
            {/* Rank 2 Slot (Position 2 on screen - dynamically styled based on rank2.rank) */}
            {rank2 && (() => {
              const s2 = getPodiumStyle(rank2.rank);
              return (
                <div className="flex-1 flex flex-col items-center">
                  {s2.showCrown && <Crown className="w-5 h-5 text-amber-400 mb-1 animate-bounce" />}
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-sm shadow-md mb-2 relative ${s2.avatarBg}`}>
                    <span>{rank2.name.charAt(0)}</span>
                    <div className={`absolute -top-2 -right-2 w-5 h-5 rounded-full ${s2.badgeBg} text-[10px] font-black flex items-center justify-center shadow`}>
                      {s2.badgeText}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-white max-w-[90px] truncate text-center">
                    {rank2.name}
                  </span>
                  <span className={`text-[11px] font-extrabold mt-0.5 ${s2.pointsColor}`}>
                    {formatPoints(rank2.balance)} pts
                  </span>
                  <div className={s2.podiumBg}>
                    {s2.podiumText}
                  </div>
                </div>
              );
            })()}

            {/* Rank 1 Slot (Position 1 center on screen) */}
            {rank1 && (() => {
              const s1 = getPodiumStyle(rank1.rank);
              return (
                <div className="flex-1 flex flex-col items-center">
                  {s1.showCrown && <Crown className="w-6 h-6 text-amber-400 mb-1 animate-bounce" />}
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-base shadow-lg mb-2 relative ${s1.avatarBg}`}>
                    <span>{rank1.name.charAt(0)}</span>
                    <div className={`absolute -top-2 -right-2 w-5 h-5 rounded-full ${s1.badgeBg} text-[10px] font-black flex items-center justify-center shadow`}>
                      {s1.badgeText}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-white max-w-[100px] truncate text-center">
                    {rank1.name}
                  </span>
                  <span className={`text-xs font-extrabold mt-0.5 ${s1.pointsColor}`}>
                    {formatPoints(rank1.balance)} pts
                  </span>
                  <div className={s1.podiumBg}>
                    {s1.podiumText}
                  </div>
                </div>
              );
            })()}

            {/* Rank 3 Slot (Position 3 on screen) */}
            {rank3 && (() => {
              const s3 = getPodiumStyle(rank3.rank);
              return (
                <div className="flex-1 flex flex-col items-center">
                  {s3.showCrown && <Crown className="w-5 h-5 text-amber-400 mb-1 animate-bounce" />}
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-sm shadow-md mb-2 relative ${s3.avatarBg}`}>
                    <span>{rank3.name.charAt(0)}</span>
                    <div className={`absolute -top-2 -right-2 w-5 h-5 rounded-full ${s3.badgeBg} text-[10px] font-black flex items-center justify-center shadow`}>
                      {s3.badgeText}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-white max-w-[90px] truncate text-center">
                    {rank3.name}
                  </span>
                  <span className={`text-[11px] font-extrabold mt-0.5 ${s3.pointsColor}`}>
                    {formatPoints(rank3.balance)} pts
                  </span>
                  <div className={s3.podiumBg}>
                    {s3.podiumText}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Competitors List */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider px-1">
          ALL COMPETITORS
        </h3>

        {loading ? (
          <div className="p-8 text-center text-slate-500 text-xs">Loading leaderboard...</div>
        ) : leaderboard.length === 0 ? (
          <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center text-slate-500 text-xs">
            No predictors found.
          </div>
        ) : (
          <div className="space-y-1.5">
            {leaderboard.map((player) => {
              const isCurrentUser = user?.id === player.id;
              return (
                <div
                  key={player.id}
                  className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between ${
                    isCurrentUser
                      ? 'bg-amber-500/15 border-amber-500/40 shadow-md shadow-amber-500/10'
                      : 'bg-slate-900/80 border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-6 text-center text-xs font-bold ${
                        player.rank === 1
                          ? 'text-amber-400'
                          : player.rank === 2
                          ? 'text-slate-300'
                          : player.rank === 3
                          ? 'text-amber-600'
                          : 'text-slate-500'
                      }`}
                    >
                      #{player.rank}
                    </span>

                    <div className="w-8 h-8 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-white">
                      {player.name.charAt(0)}
                    </div>

                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>{player.name}</span>
                        {isCurrentUser && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-500 text-black text-[9px] font-black uppercase">
                            YOU
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        @{player.username} • {player.win_rate}% win rate
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-xs font-extrabold text-amber-400 font-display">
                      {formatPoints(player.balance)} pts
                    </div>
                    <div className="text-[10px] text-emerald-400 font-medium">
                      +{formatPoints(player.total_won)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ShareModal isOpen={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
  );
}

export default LeaderboardPage;
