import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { MatchCard } from '../components/MatchCard';
import { PredictionModal } from '../components/PredictionModal';
import { Trophy, Search, RefreshCw, Calendar } from 'lucide-react';

export const MatchesPage = () => {
  const { user, balance, refreshBalance, currentSeason } = useAuth();

  const [matches, setMatches] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState('ALL'); // 'ALL' | 'TODAY' | 'UPCOMING' | 'COMPLETED'
  const [selectedMatch, setSelectedMatch] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchMatchesAndPredictions = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      const res = await fetch('/api/matches', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });

      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.matches)) {
          setMatches(data.matches);
          const userPreds = data.matches
            .filter((m) => m.user_prediction)
            .map((m) => m.user_prediction);
          setPredictions(userPreds);
          setLoading(false);
          setRefreshing(false);
          return;
        }
      }

      // Fallback
      const { data: matchesData } = await supabase
        .from('matches')
        .select('*')
        .order('toss_time_utc', { ascending: true });

      if (matchesData) {
        setMatches(matchesData);
      }

      if (user?.id) {
        const { data: predsData } = await supabase
          .from('predictions')
          .select('*')
          .eq('user_id', user.id);

        if (predsData) {
          setPredictions(predsData);
        }
      }
    } catch (err) {
      console.error('Error fetching matches:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchMatchesAndPredictions();
    // Auto-poll matches every 15s to instantly receive real-time weather delays, toss updates, and winners
    const interval = setInterval(fetchMatchesAndPredictions, 15000);
    return () => clearInterval(interval);
  }, [user]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshBalance(), fetchMatchesAndPredictions()]);
  };

  const activeSeason = currentSeason || 2027;
  const prevSeason = activeSeason - 1;

  const filteredMatches = matches.filter((m) => {
    const q = searchQuery.toLowerCase().trim();
    const t1 = (m.team1 || m.team_a || '').toLowerCase();
    const t2 = (m.team2 || m.team_b || '').toLowerCase();
    const venue = (m.venue || '').toLowerCase();

    const matchesSearch = !q || t1.includes(q) || t2.includes(q) || venue.includes(q);
    if (!matchesSearch) return false;

    const tossDate = new Date(m.toss_time_utc).toISOString().split('T')[0];
    const matchSeason = m.season || parseInt((m.match_date || '').split('-')[0], 10);

    // Rule: Since it is a new website, do not consider 2026 matches (only >= 2027)
    if (matchSeason && matchSeason < 2027) return false;

    if (filterTab === 'TODAY') {
      return tossDate === todayStr && m.status !== 'COMPLETED' && matchSeason === activeSeason;
    }
    if (filterTab === 'UPCOMING') {
      return (m.status === 'UPCOMING' || m.status === 'LIVE' || m.status === 'IN_PROGRESS' || m.status === 'TOSS_COMPLETED') &&
             matchSeason === activeSeason;
    }
    if (filterTab === 'COMPLETED') {
      // Completed matches section: maintain only previous year's matches and current year completed matches
      // Once 2027 is completed, 2026 should not show; 2027 should show, and 2028 in upcoming
      return m.status === 'COMPLETED' &&
             (matchSeason === activeSeason || matchSeason === prevSeason) &&
             matchSeason >= 2027;
    }
    // 'ALL' tab
    return (matchSeason === activeSeason || (matchSeason === prevSeason && m.status === 'COMPLETED')) &&
           matchSeason >= 2027;
  });

  return (
    <div className="space-y-4 pb-12">
      {/* Mobile Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-400 uppercase tracking-wider mb-0.5">
            <Trophy className="w-3 h-3" />
            <span>IPL {currentSeason || 2027} Schedule</span>
          </div>
          <h1 className="text-xl font-black text-white tracking-tight">
            MATCH PREDICTIONS
          </h1>
        </div>

        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white active:scale-95 transition-all"
          title="Refresh Matches"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-amber-400' : ''}`} />
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800 overflow-x-auto no-scrollbar">
        {[
          { id: 'ALL', label: 'All' },
          { id: 'TODAY', label: 'Today' },
          { id: 'UPCOMING', label: 'Upcoming' },
          { id: 'COMPLETED', label: 'Completed' }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilterTab(tab.id)}
            className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all text-center whitespace-nowrap ${
              filterTab === tab.id
                ? 'bg-amber-500 text-black shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search team or stadium..."
          className="w-full bg-slate-900/90 border border-slate-800 focus:border-amber-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
        />
      </div>

      {/* Matches List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-44 rounded-2xl bg-slate-900/50 border border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : filteredMatches.length === 0 ? (
        <div className="p-8 rounded-2xl bg-gradient-to-br from-slate-900/90 to-slate-950 border border-slate-800 text-center shadow-xl">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto mb-3 shadow-inner">
            <Calendar className="w-6 h-6" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-800 text-amber-400 text-[10px] font-bold uppercase tracking-wider mb-2 border border-slate-700/60">
            <span>Awaiting Official Fixtures</span>
          </div>
          <h3 className="text-base font-black text-white mb-1.5 font-display tracking-tight">
            {filterTab === 'COMPLETED'
              ? (prevSeason >= 2027 ? `No Completed Matches for IPL ${prevSeason}` : `No Completed Matches for IPL ${activeSeason}`)
              : `IPL ${activeSeason} Fixtures Not Announced Yet`}
          </h3>
          <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
            {searchQuery
              ? `No fixtures matching "${searchQuery}".`
              : filterTab === 'COMPLETED'
              ? (prevSeason >= 2027 ? `Completed match records from IPL ${prevSeason} will appear here.` : `Completed match records for IPL ${activeSeason} will appear here.`)
              : `Official schedule for IPL ${activeSeason} has not been announced yet by BCCI. Real matches, authentic dates, and venues will appear here as soon as the tournament schedule is officially released.`}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredMatches.map((match) => {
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
            fetchMatchesAndPredictions();
          }}
        />
      )}
    </div>
  );
};

export default MatchesPage;
