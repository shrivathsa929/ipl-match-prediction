import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { MatchCard } from '../components/MatchCard';
import { PredictionModal } from '../components/PredictionModal';
import { ShareModal } from '../components/ShareModal';
import { formatPoints, getTeamData } from '../utils/teams';
import { formatToISTDate, formatToISTTime } from '../utils/time';
import {
  Coins,
  Trophy,
  Calendar,
  Clock,
  TrendingUp,
  AlertTriangle,
  History,
  ShieldAlert,
  ChevronRight,
  Sparkles,
  RefreshCw,
  Flame,
  CheckCircle2,
  XCircle,
  Share2,
  Medal,
  Crown,
  Zap
} from 'lucide-react';

export const UserDashboard = () => {
  const { user, profile, balance, balanceStats, cardsData, refreshBalance, currentSeason } = useAuth();

  const [matches, setMatches] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [recentTransactions, setRecentTransactions] = useState([]);
  const [userRankInfo, setUserRankInfo] = useState(null);
  const [totalCompetitors, setTotalCompetitors] = useState(0);
  const [systemSettings, setSystemSettings] = useState({
    default_min_prediction: 50,
    default_max_prediction: 500,
    predictions_globally_enabled: true
  });
  const [loading, setLoading] = useState(true);
  const [selectedMatch, setSelectedMatch] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  // Fetch Dashboard & Competition Data
  const loadDashboardData = async () => {
    if (!user) return;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      // 1. Fetch system settings
      const { data: settingsData } = await supabase
        .from('system_settings')
        .select('*')
        .single();
      if (settingsData) {
        setSystemSettings(settingsData);
      }

      // 2. Fetch matches (upcoming and live)
      let fetchedMatches = [];
      try {
        const res = await fetch('/api/matches', { headers });
        if (res.ok) {
          const apiData = await res.json();
          if (apiData && Array.isArray(apiData.matches)) {
            fetchedMatches = apiData.matches;
          }
        }
      } catch (e) {
        console.warn('API matches fetch fallback');
      }

      if (fetchedMatches.length === 0) {
        const { data: matchesData } = await supabase
          .from('matches')
          .select('*')
          .order('toss_time_utc', { ascending: true });
        fetchedMatches = matchesData || [];
      }

      // 3. Fetch user predictions
      const { data: userPreds } = await supabase
        .from('predictions')
        .select(`*, match:matches(*)`)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      // 4. Fetch recent transactions
      const { data: txData } = await supabase
        .from('balance_transactions')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(4);

      // 5. Fetch competition leaderboard & user position
      try {
        const lbRes = await fetch('/api/leaderboard', { headers });
        if (lbRes.ok) {
          const lbData = await lbRes.json();
          setUserRankInfo(lbData.current_user);
          setTotalCompetitors(lbData.total_competitors || 0);
        }
      } catch (err) {
        console.warn('Leaderboard fetch error:', err);
      }

      setMatches(fetchedMatches);
      setPredictions(userPreds || []);
      setRecentTransactions(txData || []);
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
    // Auto-poll dashboard data every 20s for live match delays, toss updates, and balance payouts
    const interval = setInterval(loadDashboardData, 20000);
    return () => clearInterval(interval);
  }, [user]);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([refreshBalance(), loadDashboardData()]);
  };

  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];

  const todaysMatches = matches.filter((m) => {
    const tossDate = new Date(m.toss_time_utc).toISOString().split('T')[0];
    return tossDate === todayStr && m.status !== 'COMPLETED';
  });

  const upcomingMatches = matches.filter((m) => {
    const tossDate = new Date(m.toss_time_utc).toISOString().split('T')[0];
    return tossDate > todayStr && m.status === 'UPCOMING';
  });

  const pendingPredictions = predictions.filter((p) => p.status === 'PENDING');

  return (
    <div className="space-y-4 pb-12">
      {/* User Welcome & Quick Balance Header */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950/20 border border-slate-800 p-4 shadow-md">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-400 uppercase tracking-wider mb-0.5">
              <Sparkles className="w-3 h-3" />
              <span>IPL {currentSeason || 2027} Season</span>
            </div>
            <h1 className="text-lg font-black text-white tracking-tight">
              Hey, {profile?.username || profile?.full_name?.split(' ')[0] || 'Predictor'}! 🏏
            </h1>
          </div>
          <button
            onClick={() => setShareOpen(true)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xs font-bold active:scale-95 transition-transform"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Invite</span>
          </button>
        </div>

        {/* Balance & Limits Quick Strip */}
        <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-slate-800/80">
          <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Virtual Points
            </span>
            <div className="text-xl font-black text-amber-400 mt-0.5">
              {formatPoints(balance)} <span className="text-[11px] font-semibold text-slate-400">pts</span>
            </div>
          </div>
          <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Prediction Limit
            </span>
            <div className="text-sm font-bold text-white mt-1">
              {systemSettings.default_min_prediction} - {systemSettings.default_max_prediction} <span className="text-[10px] text-slate-400">pts</span>
            </div>
          </div>
        </div>
      </div>

      {/* 🏆 USER COMPETITION POSITION CARD */}
      <div className="rounded-2xl bg-gradient-to-r from-amber-950/50 via-slate-900 to-slate-900 border border-amber-500/40 p-4 shadow-lg shadow-amber-500/5 relative overflow-hidden">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-400">
              <Trophy className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-black text-white uppercase tracking-wider block">
                COMPETITION STANDING
              </span>
              <span className="text-[10px] text-slate-400">
                Live IPL Prediction Arena Leaderboard
              </span>
            </div>
          </div>
          <Link
            to="/leaderboard"
            className="text-xs font-bold text-amber-400 hover:text-amber-300 flex items-center gap-0.5"
          >
            <span>Full Board</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Rank Highlights */}
        <div className="grid grid-cols-3 gap-2 bg-slate-950/70 p-3 rounded-xl border border-slate-800/80 text-center">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase block">Your Rank</span>
            <div className="text-xl font-black text-white mt-0.5 flex items-center justify-center gap-1">
              {userRankInfo?.rank === 1 && <Crown className="w-4 h-4 text-amber-400" />}
              {userRankInfo?.rank === 2 && <Medal className="w-4 h-4 text-slate-300" />}
              {userRankInfo?.rank === 3 && <Medal className="w-4 h-4 text-amber-600" />}
              <span>#{userRankInfo?.rank || 1}</span>
            </div>
            <span className="text-[9px] text-slate-500">of {totalCompetitors || 1} players</span>
          </div>

          <div className="border-x border-slate-800">
            <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Won</span>
            <div className="text-xl font-black text-emerald-400 mt-0.5">
              +{formatPoints(balanceStats?.total_won || userRankInfo?.total_won || 0)}
            </div>
            <span className="text-[9px] text-slate-500">points won</span>
          </div>

          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase block">Win Rate</span>
            <div className="text-xl font-black text-cyan-400 mt-0.5">
              {userRankInfo?.win_rate || 0}%
            </div>
            <span className="text-[9px] text-slate-500">accuracy</span>
          </div>
        </div>

        {/* Motivational percentile banner */}
        <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-300 bg-amber-500/10 px-2.5 py-1.5 rounded-lg border border-amber-500/20">
          <span>
            {userRankInfo?.rank === 1
              ? '👑 You are leading the tournament! Defend your #1 rank!'
              : userRankInfo?.percentile
              ? `🔥 You are in the Top ${userRankInfo.percentile}% of all predictors!`
              : '⚡ Win matches to jump into the Top 3 Podium!'}
          </span>
          <button
            onClick={() => setShareOpen(true)}
            className="text-[10px] font-black text-amber-400 uppercase underline ml-2 shrink-0"
          >
            Share Rank
          </button>
        </div>
      </div>

      {/* 🃏 POWER CARDS STATUS WIDGET (Double or Half) */}
      <div className="rounded-2xl bg-gradient-to-r from-purple-950/40 via-slate-900 to-indigo-950/30 border border-purple-500/35 p-3.5 shadow-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-purple-500/20 text-purple-400">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                <span>POWER CARDS</span>
                <span className="px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 text-[9px] font-bold">
                  Double / Half
                </span>
              </div>
              <p className="text-[10px] text-slate-400">
                Win doubles your balance; loss deducts half. No points stake needed!
              </p>
            </div>
          </div>

          <div className="text-right">
            <div className="text-sm font-black text-purple-300">
              {cardsData?.cards_used ?? 0} / {cardsData?.total_cards_allowed ?? 2} <span className="text-[10px] text-slate-400 font-normal">Used</span>
            </div>
            <div className="text-[10px] font-bold">
              {(cardsData?.cards_remaining ?? 0) > 0 ? (
                <span className="text-emerald-400">⚡ {cardsData.cards_remaining} Available</span>
              ) : (
                <span className="text-slate-500">🚫 0 Left</span>
              )}
            </div>
          </div>
        </div>

        {/* Card visual slots */}
        <div className="grid grid-cols-2 gap-2 mt-2.5 pt-2.5 border-t border-purple-500/20">
          {Array.from({ length: cardsData?.total_cards_allowed ?? 2 }).map((_, idx) => {
            const isUsed = idx < (cardsData?.cards_used ?? 0);
            return (
              <div
                key={idx}
                className={`py-1.5 px-2.5 rounded-xl border text-center text-[10px] font-bold flex items-center justify-center gap-1.5 transition-all ${
                  isUsed
                    ? 'bg-slate-950/50 border-slate-800 text-slate-500 line-through'
                    : 'bg-purple-950/50 border-purple-500/40 text-purple-300 shadow-sm shadow-purple-500/10'
                }`}
              >
                <span>🃏 Power Card #{idx + 1}</span>
                <span>{isUsed ? '✓ Used' : '⚡ Ready'}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Toss Deadline & Deduction Rule Notice */}
      <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-start gap-2.5 text-xs">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-0.5 leading-snug">
          <span className="font-bold text-amber-300 block text-[11px]">
            Toss Deadline Rule (IST)
          </span>
          <p className="text-[11px] text-slate-400">
            Predictions close at scheduled Toss Time. If you skip a match, minimum <strong className="text-amber-400">{systemSettings.default_min_prediction} pts</strong> are auto-deducted after toss. If you win, you receive <strong className="text-emerald-400">2x your stake</strong>!
          </p>
        </div>
      </div>

      {/* TODAY'S FIXTURES */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <h2 className="text-sm font-black text-white uppercase tracking-wider">
              Today's Clashes
            </h2>
          </div>
          <Link
            to="/matches"
            className="text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-0.5"
          >
            <span>All Matches</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {todaysMatches.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-center text-xs text-slate-400">
            No matches scheduled for today. Check upcoming fixtures below!
          </div>
        ) : (
          <div className="space-y-3">
            {todaysMatches.map((match) => {
              const userPred = predictions.find((p) => p.match_id === match.id);
              return (
                <MatchCard
                  key={match.id}
                  match={match}
                  userPrediction={userPred}
                  onPredict={(m) => setSelectedMatch(m)}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* UPCOMING MATCHES */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black text-white uppercase tracking-wider">
            Upcoming Fixtures
          </h2>
          <Link
            to="/matches"
            className="text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-0.5"
          >
            <span>See All</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {upcomingMatches.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-center text-xs text-slate-400">
            IPL {currentSeason || 2027} fixtures have not been announced yet by BCCI. Real matches will appear once official fixtures are released.
          </div>
        ) : (
          <div className="space-y-3">
            {upcomingMatches.slice(0, 3).map((match) => {
              const userPred = predictions.find((p) => p.match_id === match.id);
              return (
                <MatchCard
                  key={match.id}
                  match={match}
                  userPrediction={userPred}
                  onPredict={(m) => setSelectedMatch(m)}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* RECENT PREDICTIONS & RECENT TRANSACTIONS */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span>My Recent Picks</span>
          </h3>
          <Link
            to="/history"
            className="text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-0.5"
          >
            <span>History</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="rounded-xl bg-slate-900/80 border border-slate-800 divide-y divide-slate-800/80 overflow-hidden">
          {predictions.length === 0 ? (
            <div className="p-4 text-center text-slate-500 text-xs">
              No predictions submitted yet. Pick a match above!
            </div>
          ) : (
            predictions.slice(0, 3).map((p) => {
              const team = getTeamData(p.predicted_team);
              const isWon = p.status === 'WON';
              const isLost = p.status === 'LOST';
              const isMissed = p.status === 'MISSED';
              const isCard = p.is_card === true || p.points === 0 || p.predicted_amount === 0;

              return (
                <div key={p.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center font-bold text-[10px]"
                      style={{
                        backgroundColor: `${team.color}25`,
                        color: team.color,
                        border: `1px solid ${team.color}40`
                      }}
                    >
                      {team.shortName}
                    </div>
                    <div>
                      <div className="font-bold text-white text-xs">
                        {p.match?.team1_short || p.match?.team_a} vs {p.match?.team2_short || p.match?.team_b}
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {isMissed ? (
                          <strong className="text-red-400">Bet is not placed</strong>
                        ) : (
                          <>Pick: <strong className="text-slate-200">{p.predicted_team}</strong></>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="font-bold text-white text-xs">
                      {isCard ? (
                        <span className="text-purple-400 font-black">🃏 Power Card</span>
                      ) : (
                        <span>{p.predicted_amount || p.points} pts</span>
                      )}
                    </div>
                    {isWon && (
                      <span className="text-emerald-400 text-[10px] font-bold">
                        {isCard ? 'Won (Doubled 2x)' : `Won (+${p.payout_amount})`}
                      </span>
                    )}
                    {isLost && (
                      <span className="text-red-400 text-[10px] font-medium">
                        {isCard ? 'Lost (-50% Balance)' : `Lost (-${p.predicted_amount || p.points})`}
                      </span>
                    )}
                    {isMissed && (
                      <span className="text-red-400 text-[10px] font-bold">
                        Bet is not placed (-{p.points || p.predicted_amount} pts)
                      </span>
                    )}
                    {p.status === 'PENDING' && (
                      <span className="text-slate-400 text-[10px]">Pending</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Prediction Modal */}
      {selectedMatch && (
        <PredictionModal
          match={selectedMatch}
          userBalance={balance}
          existingPrediction={predictions.find((p) => p.match_id === selectedMatch.id)}
          onClose={() => setSelectedMatch(null)}
          onSuccess={() => {
            setSelectedMatch(null);
            refreshBalance();
            loadDashboardData();
          }}
        />
      )}

      {/* Share Modal */}
      <ShareModal isOpen={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
  );
};

export default UserDashboard;
