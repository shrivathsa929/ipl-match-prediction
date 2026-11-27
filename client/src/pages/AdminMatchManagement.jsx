import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { IPL_TEAMS, getTeamData, formatPoints } from '../utils/teams';
import { formatToISTDate, formatToISTTime, istDateTimeToUtc, utcToIstInputValue } from '../utils/time';
import {
  Calendar,
  Plus,
  Edit2,
  CheckCircle,
  Trophy,
  AlertCircle,
  CheckCircle2,
  Clock,
  MapPin,
  PlayCircle,
  XCircle,
  HelpCircle,
  CloudRain,
  Zap,
  RefreshCw
} from 'lucide-react';

export const AdminMatchManagement = () => {
  const [matches, setMatches] = useState([]);
  const [season, setSeason] = useState(2027);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [syncTelemetry, setSyncTelemetry] = useState(null);

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingMatch, setEditingMatch] = useState(null);
  const [resolvingMatch, setResolvingMatch] = useState(null);
  const [delayingMatch, setDelayingMatch] = useState(null);
  const [delayMinutes, setDelayMinutes] = useState(30);
  const [delayReason, setDelayReason] = useState('Toss delayed due to rain / wet outfield');
  const [actionLoading, setActionLoading] = useState(false);

  // Add / Edit form state
  const [formData, setFormData] = useState({
    teamA: 'Chennai Super Kings',
    teamB: 'Mumbai Indians',
    tossTimeIst: '', // YYYY-MM-DDTHH:mm
    matchStartTimeIst: '',
    venue: 'Wankhede Stadium, Mumbai',
    minPrediction: '',
    maxPrediction: '',
    predictionsEnabled: true,
    status: 'UPCOMING'
  });

  // Resolve form state
  const [winningTeam, setWinningTeam] = useState('');

  const fetchMatches = async () => {
    try {
      // Fetch real matches via API first
      const res = await fetch('/api/matches');
      if (res.ok) {
        const data = await res.json();
        if (data?.season) setSeason(data.season);
        if (data && Array.isArray(data.matches) && data.matches.length > 0) {
          setMatches(data.matches);
          setLoading(false);
          return;
        }
      }

      // Fallback: direct Supabase
      const { data, error } = await supabase
        .from('matches')
        .select('*')
        .order('toss_time_utc', { ascending: true });

      if (data) setMatches(data);
    } catch (err) {
      console.error('Error fetching matches:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSyncRealFixtures = async () => {
    setActionLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/matches/sync-real', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setStatusMsg(`Successfully synchronized ${data.matchesCount || 'all'} real IPL ${data.season || season} matches with authentic team franchises and stadiums!`);
        await fetchMatches();
      } else {
        setErrorMsg(data.error || 'Failed to sync real IPL matches');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Error communicating with sync service');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAdvanceSeason = async () => {
    const nextSeason = season + 1;
    if (!window.confirm(`Are you sure you want to advance to IPL ${nextSeason} season? This will automatically generate and load the full tournament schedule for IPL ${nextSeason}.`)) {
      return;
    }

    setActionLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/matches/advance-season', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ season: nextSeason })
      });
      const data = await res.json();
      if (res.ok) {
        setSeason(nextSeason);
        setStatusMsg(`🏆 Successfully advanced to IPL ${nextSeason}! Loaded ${data.fixturesCount} tournament fixtures.`);
        await fetchMatches();
      } else {
        setErrorMsg(data.error || 'Failed to advance season');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Error advancing season');
    } finally {
      setActionLoading(false);
    }
  };

  const fetchSyncStatus = async () => {
    try {
      const res = await fetch('/api/matches/sync-live-status');
      if (res.ok) {
        const data = await res.json();
        setSyncTelemetry(data);
      }
    } catch {}
  };

  const handleTriggerLiveSync = async () => {
    setActionLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/matches/sync-live-status', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setSyncTelemetry(data.telemetry);
        setStatusMsg(`⚡ Online Live Sync Complete: Checked matches on ESPNcricinfo & Live Match Centers. (Delays: ${data.result?.delaysHandled || 0}, Tosses: ${data.result?.tossesHandled || 0}, Resolved: ${data.result?.matchesResolved || 0})`);
        await fetchMatches();
      } else {
        setErrorMsg(data.error || 'Failed to trigger online sync');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Error communicating with sync service');
    } finally {
      setActionLoading(false);
    }
  };

  useEffect(() => {
    fetchMatches();
    fetchSyncStatus();
    const interval = setInterval(fetchSyncStatus, 15000);
    return () => clearInterval(interval);
  }, []);

  const openAddModal = () => {
    // Default to tomorrow 19:30 IST
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateStr = tomorrow.toISOString().split('T')[0];

    setFormData({
      teamA: 'Chennai Super Kings',
      teamB: 'Mumbai Indians',
      tossTimeIst: `${dateStr}T19:00`,
      matchStartTimeIst: `${dateStr}T19:30`,
      venue: 'Wankhede Stadium, Mumbai',
      minPrediction: '',
      maxPrediction: '',
      predictionsEnabled: true,
      status: 'UPCOMING'
    });
    setEditingMatch(null);
    setIsAddModalOpen(true);
  };

  const openEditModal = (match) => {
    setEditingMatch(match);
    setFormData({
      teamA: match.team_a,
      teamB: match.team_b,
      tossTimeIst: utcToIstInputValue(match.toss_time_utc),
      matchStartTimeIst: utcToIstInputValue(match.match_start_time_utc || match.toss_time_utc),
      venue: match.venue,
      minPrediction: match.min_prediction ? match.min_prediction.toString() : '',
      maxPrediction: match.max_prediction ? match.max_prediction.toString() : '',
      predictionsEnabled: match.predictions_enabled,
      status: match.status
    });
    setIsAddModalOpen(true);
  };

  const handleSaveMatch = async (e) => {
    e.preventDefault();
    setActionLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);

    if (formData.teamA === formData.teamB) {
      setErrorMsg('Team A and Team B must be different.');
      setActionLoading(false);
      return;
    }

    try {
      const tossUtc = istDateTimeToUtc(formData.tossTimeIst);
      const matchStartUtc = formData.matchStartTimeIst
        ? istDateTimeToUtc(formData.matchStartTimeIst)
        : tossUtc;

      if (editingMatch) {
        // Update match
        const { error } = await supabase.rpc('admin_update_match', {
          p_match_id: editingMatch.id,
          p_team_a: formData.teamA,
          p_team_b: formData.teamB,
          p_toss_time_utc: tossUtc,
          p_match_start_time_utc: matchStartUtc,
          p_venue: formData.venue,
          p_min_prediction: formData.minPrediction ? parseInt(formData.minPrediction, 10) : null,
          p_max_prediction: formData.maxPrediction ? parseInt(formData.maxPrediction, 10) : null,
          p_predictions_enabled: formData.predictionsEnabled,
          p_status: formData.status
        });
        if (error) throw error;
        setStatusMsg('Match details updated successfully.');
      } else {
        // Create match
        const { error } = await supabase.rpc('admin_create_match', {
          p_team_a: formData.teamA,
          p_team_b: formData.teamB,
          p_toss_time_utc: tossUtc,
          p_match_start_time_utc: matchStartUtc,
          p_venue: formData.venue,
          p_min_prediction: formData.minPrediction ? parseInt(formData.minPrediction, 10) : null,
          p_max_prediction: formData.maxPrediction ? parseInt(formData.maxPrediction, 10) : null,
          p_predictions_enabled: formData.predictionsEnabled
        });
        if (error) throw error;
        setStatusMsg('New IPL match created and added to prediction arena.');
      }

      setIsAddModalOpen(false);
      fetchMatches();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save match.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleResolveMatch = async (e) => {
    e.preventDefault();
    if (!resolvingMatch || !winningTeam) return;

    setActionLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);

    try {
      const { data, error } = await supabase.rpc('admin_resolve_match', {
        p_match_id: resolvingMatch.id,
        p_winner_team: winningTeam
      });

      if (error) throw error;
      setStatusMsg(`Match completed! Declared winner: ${winningTeam}. Rewards credited to winning predictors.`);
      setResolvingMatch(null);
      setWinningTeam('');
      fetchMatches();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to resolve match.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleApplyWeatherDelay = async (e) => {
    if (e) e.preventDefault();
    if (!delayingMatch) return;

    setActionLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      const res = await fetch(`/api/matches/${delayingMatch.id}/delay-toss`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          delay_minutes: parseInt(delayMinutes, 10),
          delay_reason: delayReason
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delay toss time');

      setStatusMsg(data.message || 'Toss time rescheduled successfully! Predictions re-opened.');
      setDelayingMatch(null);
      await fetchMatches();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to apply weather delay');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-xs font-bold text-amber-400">
              <Trophy className="w-3.5 h-3.5" />
              <span>IPL {season} Season (Active)</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-semibold text-blue-400">
              <Calendar className="w-3.5 h-3.5" />
              <span>Auto Multi-Season Rollover Enabled</span>
            </div>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight font-display">
            IPL MATCH MANAGEMENT
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Active season: <strong>IPL {season}</strong>. Matches automatically roll over to <strong>IPL {season + 1}</strong> when concluded.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            onClick={handleAdvanceSeason}
            disabled={actionLoading}
            className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-400 font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50"
            title={`Advance tournament to next year (IPL ${season + 1})`}
          >
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>Advance to IPL {season + 1} ➔</span>
          </button>

          <button
            onClick={handleSyncRealFixtures}
            disabled={actionLoading}
            className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white font-bold text-xs flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50"
            title="Reload verified official fixtures for active season"
          >
            <Clock className="w-4 h-4 text-amber-400" />
            <span>Sync Real IPL {season}</span>
          </button>

          <button
            onClick={openAddModal}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black font-bold text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Add Fixture</span>
          </button>
        </div>
      </div>

      {/* Alerts */}
      {statusMsg && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 100% Autonomous Hands-off Banner */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-950/60 via-slate-900 to-sky-950/50 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0 mt-0.5">
            <Zap className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="font-bold text-white text-sm">100% Autonomous Internet Sync Active</h4>
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
            </div>
            <p className="text-slate-400 text-xs mt-1">
              <strong>Admin monitoring is NOT required.</strong> The server autonomously polls ESPNcricinfo &amp; Live Match Centers every 30 seconds:
              weather delays are automatically rescheduled, toss locks are applied when the real toss takes place, and winner payouts are auto-distributed.
            </p>
            {syncTelemetry && (
              <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] text-slate-400 font-mono">
                <span>Last checked: {new Date(syncTelemetry.last_checked_at).toLocaleTimeString()}</span>
                <span>• Checked matches: {syncTelemetry.matches_checked || 0}</span>
                <span>• Sources: {syncTelemetry.sources?.join(', ')}</span>
              </div>
            )}
          </div>
        </div>

        <button
          onClick={handleTriggerLiveSync}
          disabled={actionLoading}
          className="px-3.5 py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold text-xs flex items-center gap-2 transition-all shrink-0 active:scale-95 disabled:opacity-50"
          title="Query ESPNcricinfo and cricket feeds now"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${actionLoading ? 'animate-spin' : ''}`} />
          <span>Check Online Now</span>
        </button>
      </div>

      {/* Matches List */}
      <div className="rounded-3xl bg-slate-900/80 border border-slate-800 overflow-hidden shadow-xl">
        <div className="p-5 border-b border-slate-800">
          <h3 className="font-bold text-white text-base font-display">
            ALL FIXTURES ({matches.length})
          </h3>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-500 text-sm">Loading matches...</div>
        ) : matches.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">
            No fixtures for IPL {season}. Click "Sync Real IPL {season}" or "Add New Fixture" above.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {matches.map((m) => {
              const teamA = getTeamData(m.team_a);
              const teamB = getTeamData(m.team_b);
              const isCompleted = m.status === 'COMPLETED';

              return (
                <div
                  key={m.id}
                  className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-800/30 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="px-2.5 py-1 rounded-lg text-xs font-bold"
                          style={{
                            backgroundColor: `${teamA.color}20`,
                            color: teamA.color,
                            border: `1px solid ${teamA.color}40`
                          }}
                        >
                          {teamA.name}
                        </span>
                        <span className="text-xs font-bold text-slate-500">VS</span>
                        <span
                          className="px-2.5 py-1 rounded-lg text-xs font-bold"
                          style={{
                            backgroundColor: `${teamB.color}20`,
                            color: teamB.color,
                            border: `1px solid ${teamB.color}40`
                          }}
                        >
                          {teamB.name}
                        </span>
                      </div>

                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          m.status === 'UPCOMING'
                            ? 'bg-blue-500/20 text-blue-400'
                            : m.status === 'LIVE'
                            ? 'bg-emerald-500/20 text-emerald-400 animate-pulse'
                            : m.status === 'COMPLETED'
                            ? 'bg-purple-500/20 text-purple-400'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {m.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                      <span className="flex items-center gap-1 text-amber-400 font-semibold">
                        <Clock className="w-3.5 h-3.5" />
                        Toss IST: {formatToISTDate(m.toss_time_utc)} at {formatToISTTime(m.toss_time_utc)}
                      </span>
                      <span className="flex items-center gap-1 text-slate-400">
                        <MapPin className="w-3.5 h-3.5" />
                        {m.venue}
                      </span>
                      {m.min_prediction && (
                        <span>
                          Limits: {m.min_prediction} - {m.max_prediction} pts
                        </span>
                      )}
                    </div>

                    {isCompleted && m.winner_team && (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs font-bold text-emerald-400">
                        <Trophy className="w-3.5 h-3.5" />
                        <span>Winner: {m.winner_team}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 self-start md:self-center">
                    {!isCompleted && (
                      <button
                        onClick={() => {
                          setDelayingMatch(m);
                          setDelayMinutes(30);
                          setDelayReason('Toss delayed due to rain / wet outfield');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-400 text-xs font-bold flex items-center gap-1 transition-all"
                        title="Delay or reschedule toss time due to weather conditions"
                      >
                        <CloudRain className="w-3.5 h-3.5" />
                        <span>Weather Delay</span>
                      </button>
                    )}

                    {!isCompleted && (
                      <button
                        onClick={() => {
                          setResolvingMatch(m);
                          setWinningTeam(m.team_a);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-400 text-xs font-bold flex items-center gap-1 transition-all"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>Declare Winner</span>
                      </button>
                    )}

                    <button
                      onClick={() => openEditModal(m)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1 transition-all"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Match Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="max-w-lg w-full rounded-3xl bg-slate-900 border border-slate-800 p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-xl font-bold text-white font-display mb-1">
              {editingMatch ? 'EDIT IPL FIXTURE' : 'ADD NEW IPL FIXTURE'}
            </h3>
            <p className="text-xs text-slate-400 mb-6">
              Match schedule and toss deadline must be entered in Indian Standard Time (IST).
            </p>

            <form onSubmit={handleSaveMatch} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Home Team (Franchise)
                  </label>
                  <select
                    value={formData.teamA}
                    onChange={(e) => {
                      const selected = e.target.value;
                      const teamInfo = IPL_TEAMS.find(t => t.name === selected);
                      setFormData({
                        ...formData,
                        teamA: selected,
                        venue: teamInfo?.homeVenue || formData.venue
                      });
                    }}
                    className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
                  >
                    {IPL_TEAMS.map((t) => (
                      <option key={t.id} value={t.name}>
                        {t.name} ({t.short})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Away Team (Franchise)
                  </label>
                  <select
                    value={formData.teamB}
                    onChange={(e) => setFormData({ ...formData, teamB: e.target.value })}
                    className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
                  >
                    {IPL_TEAMS.map((t) => (
                      <option key={t.id} value={t.name}>
                        {t.name} ({t.short})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Scheduled Toss Time (IST) *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={formData.tossTimeIst}
                  onChange={(e) => setFormData({ ...formData, tossTimeIst: e.target.value })}
                  className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-amber-500"
                />
                <p className="text-[11px] text-amber-400 mt-1">
                  Predictions close strictly at this toss timestamp!
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Match First Ball Start Time (IST)
                </label>
                <input
                  type="datetime-local"
                  value={formData.matchStartTimeIst}
                  onChange={(e) => setFormData({ ...formData, matchStartTimeIst: e.target.value })}
                  className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                  Venue / Stadium
                </label>
                <input
                  type="text"
                  required
                  value={formData.venue}
                  onChange={(e) => setFormData({ ...formData, venue: e.target.value })}
                  className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Min Pred Limit (Optional)
                  </label>
                  <input
                    type="number"
                    placeholder="Leave empty for default"
                    value={formData.minPrediction}
                    onChange={(e) => setFormData({ ...formData, minPrediction: e.target.value })}
                    className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Max Pred Limit (Optional)
                  </label>
                  <input
                    type="number"
                    placeholder="Leave empty for default"
                    value={formData.maxPrediction}
                    onChange={(e) => setFormData({ ...formData, maxPrediction: e.target.value })}
                    className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {editingMatch && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1">
                    Match Status
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
                  >
                    <option value="UPCOMING">UPCOMING</option>
                    <option value="LIVE">LIVE</option>
                    <option value="COMPLETED">COMPLETED</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                </div>
              )}

              <div className="pt-2 flex items-center justify-between">
                <span className="text-xs text-slate-300 font-medium">
                  Predictions Open for this match
                </span>
                <input
                  type="checkbox"
                  checked={formData.predictionsEnabled}
                  onChange={(e) =>
                    setFormData({ ...formData, predictionsEnabled: e.target.checked })
                  }
                  className="w-4 h-4 rounded text-amber-500 bg-slate-900 border-slate-700"
                />
              </div>

              <div className="flex gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition-all disabled:opacity-50"
                >
                  {actionLoading ? 'Saving...' : 'Save Fixture'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Declare Winner Modal */}
      {resolvingMatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="max-w-md w-full rounded-3xl bg-slate-900 border border-slate-800 p-6 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center mb-4">
              <Trophy className="w-6 h-6" />
            </div>

            <h3 className="text-lg font-bold text-white font-display mb-1">
              DECLARE MATCH WINNER
            </h3>
            <p className="text-xs text-slate-400 mb-4 leading-relaxed">
              Resolving this match will mark it as <strong className="text-white">COMPLETED</strong> and automatically credit double points (2x stake) to all users who correctly predicted the winning team!
            </p>

            <form onSubmit={handleResolveMatch} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                  Select Winning Team
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {[resolvingMatch.team_a, resolvingMatch.team_b].map((team) => (
                    <button
                      key={team}
                      type="button"
                      onClick={() => setWinningTeam(team)}
                      className={`p-3 rounded-xl border text-xs font-bold transition-all ${
                        winningTeam === team
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                          : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      {team}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setResolvingMatch(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading || !winningTeam}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all disabled:opacity-50"
                >
                  {actionLoading ? 'Distributing Payouts...' : 'Confirm Winner & Payout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Weather Delay Modal */}
      {delayingMatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="max-w-md w-full rounded-3xl bg-slate-900 border border-slate-800 p-6 shadow-2xl animate-fade-in">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-10 h-10 rounded-2xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center">
                <CloudRain className="w-5 h-5 text-sky-400" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white font-display">
                  WEATHER DELAY / RESCHEDULE TOSS
                </h3>
                <p className="text-xs text-slate-400">
                  {delayingMatch.team_a || delayingMatch.team1} vs {delayingMatch.team_b || delayingMatch.team2}
                </p>
              </div>
            </div>

            <div className="text-xs text-slate-300 mb-4 bg-slate-800/60 p-2.5 rounded-xl border border-slate-700/60">
              Current Toss: <strong className="text-amber-400">{formatToISTDate(delayingMatch.toss_time_utc)} at {formatToISTTime(delayingMatch.toss_time_utc)} IST</strong>
            </div>

            <form onSubmit={handleApplyWeatherDelay} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1.5">
                  Quick Delay Duration
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[15, 30, 45, 60].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDelayMinutes(mins)}
                      className={`py-2 rounded-xl text-xs font-bold transition-all border ${
                        Number(delayMinutes) === mins
                          ? 'bg-sky-500 text-black border-sky-400 shadow-md shadow-sky-500/20'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                      }`}
                    >
                      +{mins}m
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">
                  Delay Minutes (or enter custom)
                </label>
                <input
                  type="number"
                  min="1"
                  max="360"
                  value={delayMinutes}
                  onChange={(e) => setDelayMinutes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-sky-500"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-300 block mb-1">
                  Delay Reason (Shown to Users on Match Card)
                </label>
                <input
                  type="text"
                  value={delayReason}
                  onChange={(e) => setDelayReason(e.target.value)}
                  placeholder="e.g. Toss delayed due to rain / wet outfield"
                  className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs focus:outline-none focus:border-sky-500"
                  required
                />
              </div>

              <div className="p-2.5 rounded-xl bg-sky-950/40 border border-sky-500/30 text-[11px] text-sky-300 leading-relaxed">
                🌧️ Predictions will immediately re-open for all users until the new delayed toss time. Any premature missed penalties will be automatically reversed.
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDelayingMatch(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-black font-black text-xs shadow-lg shadow-sky-500/25 transition-all flex items-center justify-center gap-1.5"
                >
                  <CloudRain className="w-4 h-4 text-black" />
                  <span>{actionLoading ? 'Updating...' : 'Apply Weather Delay'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
