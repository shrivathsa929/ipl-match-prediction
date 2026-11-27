import React, { useState } from 'react';
import { X, Trophy, Coins, AlertCircle, CheckCircle2, Clock, Sparkles, Zap, ShieldAlert, Lock } from 'lucide-react';
import { getTeamInfo } from '../utils/teams';
import { formatTossTime } from '../utils/time';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

export function PredictionModal({ match, existingPrediction, onClose, onSuccess }) {
  const { balance, cardsData, refreshBalance } = useAuth();

  const existing = existingPrediction || match.user_prediction;
  const isEditing = Boolean(existing && existing.status !== 'MISSED');
  const existingPoints = (!existing?.is_card && existing?.points) ? parseInt(existing.points) : 0;

  const team1Name = match.team1 || match.team_a || 'Team 1';
  const team2Name = match.team2 || match.team_b || 'Team 2';
  const team1Short = match.team1_short || match.team_a_short || team1Name.substring(0, 3).toUpperCase();
  const team2Short = match.team2_short || match.team_b_short || team2Name.substring(0, 3).toUpperCase();

  const team1Info = getTeamInfo(team1Short || team1Name);
  const team2Info = getTeamInfo(team2Short || team2Name);

  const minPoints = match.min_prediction || match.min_prediction_points || 50;
  const maxPoints = match.max_prediction || match.max_prediction_points || 500;

  const totalCards = cardsData?.total_cards_allowed ?? 2;
  const cardsUsed = cardsData?.cards_used ?? 0;
  const cardsRemaining = cardsData?.cards_remaining ?? Math.max(0, totalCards - cardsUsed);
  // If user previously used card on this match, allow them to keep or change it
  const isCardDisabled = cardsRemaining <= 0 && (!existing?.is_card);

  // Betting mode: 'POINTS' or 'CARD'
  const [betMode, setBetMode] = useState(existing?.is_card ? 'CARD' : 'POINTS');
  const [selectedTeam, setSelectedTeam] = useState(existing?.predicted_team || '');
  const [points, setPoints] = useState(existingPoints > 0 ? existingPoints : minPoints);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handlePointsChange = (val) => {
    setError('');
    setPoints(val);
  };

  const handleQuickAdd = (addAmount) => {
    const current = Number(points) || 0;
    const next = Math.min(maxPoints, current + addAmount);
    setPoints(next);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (match.is_locked_pending_today) {
      setError("Predictions for this match are locked. You can only place bets on next day's matches after today's match is completed.");
      return;
    }

    if (!selectedTeam) {
      setError('Please select the team you predict will win the match.');
      return;
    }

    const isCard = betMode === 'CARD';

    // Validate Card mode
    if (isCard) {
      if (isCardDisabled) {
        setError(`You have already used all your available Power Cards (${cardsUsed}/${totalCards}).`);
        return;
      }
      if (balance <= 0 && !existing?.is_card) {
        setError('You need a positive virtual points balance to play a Power Card.');
        return;
      }
    } else {
      // Validate Points mode
      const numPoints = Number(points);
      if (isNaN(numPoints) || numPoints <= 0) {
        setError('Please enter a valid points amount.');
        return;
      }

      if (numPoints < minPoints) {
        setError(`Minimum prediction is ${minPoints} points.`);
        return;
      }

      if (numPoints > maxPoints) {
        setError(`Maximum prediction is ${maxPoints} points.`);
        return;
      }

      // If editing, available balance includes points from currently active prediction
      const effectiveBalance = isEditing ? (balance + existingPoints) : balance;
      if (numPoints > effectiveBalance) {
        setError(`Insufficient balance. You currently have ${balance.toLocaleString('en-IN')} available (+ ${existingPoints.toLocaleString('en-IN')} from your current pick = ${effectiveBalance.toLocaleString('en-IN')} max).`);
        return;
      }
    }

    setLoading(true);

    try {
      // Get JWT from Supabase session
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      const payload = {
        match_id: match.id,
        predicted_team: selectedTeam,
        is_card: isCard,
        points: isCard ? 0 : Number(points)
      };

      const res = await fetch('/api/predictions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit prediction');
      }

      await refreshBalance();
      if (onSuccess) onSuccess(data);
      onClose();
    } catch (err) {
      setError(err.message || 'An error occurred while submitting prediction');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-md bg-[#0F172A] border-t sm:border border-slate-750 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-900/80 shrink-0">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="font-display text-sm font-black text-white uppercase tracking-wider">
                  {isEditing ? 'CHANGE PREDICTION' : 'LOCK PREDICTION'} {match.match_number ? `• MATCH #${match.match_number}` : ''}
                </h3>
                {isEditing && (
                  <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold border border-amber-500/30">
                    EDITING
                  </span>
                )}
              </div>
              <p className="text-[10px] text-slate-400">
                Toss: {formatTossTime(match.toss_time_utc)} IST • Open until toss
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-full bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4 overflow-y-auto flex-1">
          {isEditing && (
            <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center justify-between text-xs">
              <span className="text-[11px] text-slate-400">Current pick:</span>
              <span className="font-bold text-amber-300 text-xs flex items-center gap-1">
                {existing.predicted_team} ({existing.is_card ? '🃏 POWER CARD' : `${existingPoints} pts`})
              </span>
            </div>
          )}

          {match.is_locked_pending_today && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-center gap-2.5 text-xs text-amber-300">
              <Lock className="w-4 h-4 shrink-0 text-amber-400" />
              <span>
                Predictions for this match are locked. You can only place bets on next day's matches after today's match is completed.
              </span>
            </div>
          )}
          {/* Bet Type Switcher: Standard Points vs Power Card */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Prediction Type
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950/90 rounded-2xl border border-slate-800">
              {/* Option 1: Standard Points */}
              <button
                type="button"
                onClick={() => { setBetMode('POINTS'); setError(''); }}
                className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  betMode === 'POINTS'
                    ? 'bg-amber-500 text-black shadow-md shadow-amber-500/20'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Coins className="w-3.5 h-3.5" />
                <span>Points Stake</span>
              </button>

              {/* Option 2: Power Card */}
              <button
                type="button"
                disabled={isCardDisabled}
                onClick={() => {
                  if (!isCardDisabled) {
                    setBetMode('CARD');
                    setError('');
                  }
                }}
                className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 relative ${
                  betMode === 'CARD'
                    ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-500/25'
                    : isCardDisabled
                    ? 'text-slate-600 bg-slate-900/40 cursor-not-allowed'
                    : 'text-purple-300 hover:text-white hover:bg-purple-950/30'
                }`}
              >
                <Zap className={`w-3.5 h-3.5 ${betMode === 'CARD' ? 'text-amber-300 fill-amber-300' : 'text-purple-400'}`} />
                <span>Power Card 🃏</span>
                {isCardDisabled && (
                  <span className="absolute -top-1 -right-1 px-1 rounded bg-slate-800 text-[8px] text-slate-500 border border-slate-700">
                    0 Left
                  </span>
                )}
              </button>
            </div>

            {/* Card Status Chip */}
            <div className="flex items-center justify-between text-[11px] px-1">
              <span className="text-slate-400">
                Current Balance: <strong className="text-amber-400">{balance.toLocaleString('en-IN')} pts</strong>
              </span>
              <span className={`font-semibold ${cardsRemaining > 0 ? 'text-purple-400' : 'text-slate-500'}`}>
                {cardsRemaining > 0 ? `🃏 ${cardsRemaining} of ${totalCards} Cards Left` : `All ${totalCards} Cards Used`}
              </span>
            </div>
          </div>

          {/* Team Selection */}
          <div className="space-y-2">
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Pick Winner
            </label>
            <div className="grid grid-cols-2 gap-3">
              {/* Team 1 */}
              <button
                type="button"
                onClick={() => { setSelectedTeam(team1Name); setError(''); }}
                className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center justify-center gap-1.5 ${
                  selectedTeam === team1Name
                    ? 'border-amber-400 bg-amber-500/15 shadow-md shadow-amber-500/10'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                }`}
              >
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center font-display text-lg font-black"
                  style={{
                    backgroundColor: `${team1Info.color || '#3B82F6'}25`,
                    color: team1Info.color || '#3B82F6',
                    border: `1px solid ${team1Info.color || '#3B82F6'}50`
                  }}
                >
                  {team1Short}
                </div>
                <span className="font-bold text-white text-xs text-center truncate max-w-[120px]">
                  {team1Name}
                </span>
                {selectedTeam === team1Name && (
                  <span className="flex items-center gap-1 text-[9px] font-black text-amber-400">
                    <CheckCircle2 className="w-3 h-3" /> Selected
                  </span>
                )}
              </button>

              {/* Team 2 */}
              <button
                type="button"
                onClick={() => { setSelectedTeam(team2Name); setError(''); }}
                className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center justify-center gap-1.5 ${
                  selectedTeam === team2Name
                    ? 'border-amber-400 bg-amber-500/15 shadow-md shadow-amber-500/10'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                }`}
              >
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center font-display text-lg font-black"
                  style={{
                    backgroundColor: `${team2Info.color || '#EC1C24'}25`,
                    color: team2Info.color || '#EC1C24',
                    border: `1px solid ${team2Info.color || '#EC1C24'}50`
                  }}
                >
                  {team2Short}
                </div>
                <span className="font-bold text-white text-xs text-center truncate max-w-[120px]">
                  {team2Name}
                </span>
                {selectedTeam === team2Name && (
                  <span className="flex items-center gap-1 text-[9px] font-black text-amber-400">
                    <CheckCircle2 className="w-3 h-3" /> Selected
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* DYNAMIC SECTION: POINTS INPUT VS POWER CARD BANNER */}
          {betMode === 'CARD' ? (
            /* =======================================================
               POWER CARD MODE: NO BET AMOUNT INPUT NEEDED!
               SHOWS DOUBLE-OR-HALF VISUAL BREAKDOWN
               ======================================================= */
            <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-950/60 via-slate-900 to-indigo-950/40 border-2 border-purple-500/40 shadow-xl space-y-3 animate-fadeIn">
              <div className="flex items-center justify-between border-b border-purple-500/20 pb-2">
                <div className="flex items-center gap-1.5 text-xs font-black text-purple-300 uppercase tracking-wider">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>POWER CARD ACTIVATED</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 font-bold text-[10px]">
                  No Points Stake Needed
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center">
                {/* Win scenario */}
                <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30">
                  <span className="text-[10px] font-extrabold text-emerald-400 uppercase block">
                    🏆 If You Win
                  </span>
                  <div className="text-base font-black text-emerald-300 mt-0.5">
                    DOUBLE BALANCE
                  </div>
                  <span className="text-[10px] font-mono text-emerald-400 font-bold">
                    {(balance * 2).toLocaleString('en-IN')} pts (+100%)
                  </span>
                </div>

                {/* Loss scenario */}
                <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/30">
                  <span className="text-[10px] font-extrabold text-rose-400 uppercase block">
                    ❌ If You Lose
                  </span>
                  <div className="text-base font-black text-rose-300 mt-0.5">
                    DEDUCT HALF
                  </div>
                  <span className="text-[10px] font-mono text-rose-400 font-bold">
                    -{Math.floor(balance / 2).toLocaleString('en-IN')} pts (-50%)
                  </span>
                </div>
              </div>

              <p className="text-[10px] text-slate-400 text-center leading-relaxed">
                Uses 1 of your {totalCards} tournament Power Cards. Your entire points balance is put on the line for double or half!
              </p>
            </div>
          ) : (
            /* =======================================================
               STANDARD POINTS MODE: INPUT AMOUNT
               ======================================================= */
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <label className="font-bold text-slate-400 uppercase tracking-wider">
                  Points Stake Amount
                </label>
                <span className="text-slate-400">
                  Range: {minPoints} - {maxPoints} pts
                </span>
              </div>

              <div className="relative">
                <Coins className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400" />
                <input
                  type="number"
                  min={minPoints}
                  max={maxPoints}
                  value={points}
                  onChange={(e) => handlePointsChange(e.target.value)}
                  className="w-full bg-slate-950/80 border border-slate-700 focus:border-amber-400 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white font-mono font-bold outline-none"
                  placeholder={`Between ${minPoints} and ${maxPoints}`}
                />
              </div>

              {/* Quick Increment Chips */}
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => setPoints(minPoints)}
                  className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 font-bold border border-slate-700 transition-colors"
                >
                  Min ({minPoints})
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickAdd(50)}
                  className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 font-bold border border-slate-700 transition-colors"
                >
                  +50
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickAdd(100)}
                  className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 font-bold border border-slate-700 transition-colors"
                >
                  +100
                </button>
                <button
                  type="button"
                  onClick={() => setPoints(Math.min(maxPoints, balance))}
                  className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-amber-400 font-bold border border-slate-700 transition-colors"
                >
                  Max ({Math.min(maxPoints, balance)})
                </button>
              </div>

              <div className="p-2.5 bg-amber-500/10 rounded-xl border border-amber-500/20 text-xs text-slate-300 flex items-center justify-between">
                <span>Potential Payout (2x):</span>
                <span className="font-mono font-black text-emerald-400">
                  +{((Number(points) || 0) * 2).toLocaleString('en-IN')} pts
                </span>
              </div>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="p-2.5 bg-red-950/40 border border-red-500/40 rounded-xl flex items-center gap-2 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Action CTA Buttons */}
          <div className="flex items-center gap-2 pt-1 pb-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || match.is_locked_pending_today}
              className={`flex-1 py-2.5 px-3 rounded-xl font-black text-xs shadow-lg transition-all disabled:opacity-50 flex items-center justify-center gap-1.5 ${
                match.is_locked_pending_today
                  ? 'bg-slate-800 text-amber-400/90 border border-amber-500/30 cursor-not-allowed shadow-none'
                  : betMode === 'CARD'
                  ? 'bg-gradient-to-r from-purple-500 via-indigo-500 to-purple-600 hover:from-purple-400 hover:to-indigo-400 text-white shadow-purple-500/25'
                  : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black shadow-amber-500/20'
              }`}
            >
              {loading ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  <span>Saving...</span>
                </>
              ) : match.is_locked_pending_today ? (
                <span className="flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  Locked Until Today Ends
                </span>
              ) : isEditing ? (
                <span>Update Prediction ✨</span>
              ) : betMode === 'CARD' ? (
                <span>Lock In Power Card 🃏</span>
              ) : (
                <span>Confirm Prediction</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default PredictionModal;
