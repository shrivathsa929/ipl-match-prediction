import React, { useState, useEffect } from 'react';
import { Calendar, MapPin, Clock, Coins, CheckCircle, AlertTriangle, ChevronRight, Trophy, Share2, Lock, Edit3, CloudRain } from 'lucide-react';
import CountdownTimer from './CountdownTimer';
import PredictionModal from './PredictionModal';
import { getTeamInfo } from '../utils/teams';
import { formatTossTime, formatMatchDate, isPastToss } from '../utils/time';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';

export function MatchCard({ match, userPrediction, onPredict, onPredictionSuccess }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [modalOpen, setModalOpen] = useState(false);
  const [tossExpired, setTossExpired] = useState(isPastToss(match.toss_time_utc));

  // Dynamically update tossExpired if match toss time changes (e.g. weather delay)
  useEffect(() => {
    setTossExpired(isPastToss(match.toss_time_utc));
  }, [match.toss_time_utc]);

  const team1Name = match.team1 || match.team_a || 'Team 1';
  const team2Name = match.team2 || match.team_b || 'Team 2';
  const team1Short = match.team1_short || match.team_a_short || team1Name.substring(0, 3).toUpperCase();
  const team2Short = match.team2_short || match.team_b_short || team2Name.substring(0, 3).toUpperCase();

  const team1Info = getTeamInfo(team1Short || team1Name);
  const team2Info = getTeamInfo(team2Short || team2Name);

  const minPoints = match.min_prediction || match.min_prediction_points || 50;
  const maxPoints = match.max_prediction || match.max_prediction_points || 500;

  const userPred = userPrediction || match.user_prediction;
  const isLockedPendingToday = Boolean(match.is_locked_pending_today);
  const isClosed = tossExpired || match.status !== 'UPCOMING' || match.predictions_enabled === false;

  const handlePredictClick = () => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (onPredict) {
      onPredict(match);
    } else {
      setModalOpen(true);
    }
  };

  const handleShareClash = (e) => {
    e.stopPropagation();
    const appUrl = window.location.origin;
    const text = `🏏 ${team1Short} vs ${team2Short} IPL clash! Who are you picking before the toss? Predict and win points here: ${appUrl}`;
    if (navigator.share) {
      navigator.share({ title: `${team1Short} vs ${team2Short} Prediction`, text, url: appUrl }).catch(() => {});
    } else {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
    }
  };

  return (
    <div className="cricket-gradient-card rounded-2xl p-4 border border-slate-800 hover:border-slate-700/80 transition-all hover:shadow-lg relative overflow-hidden group">
      {/* Top Meta: Match Number, Date & Venue */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 text-xs text-slate-400">
        <div className="flex items-center gap-1.5">
          {match.match_number && (
            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 font-semibold font-mono text-[10px]">
              #{match.match_number}
            </span>
          )}
          <span className="text-amber-400 font-bold text-[11px]">
            {formatMatchDate(match.match_date || match.toss_time_utc)}
          </span>
        </div>

        {/* Toss Countdown or Status Badge & Share Icon */}
        <div className="flex items-center gap-2">
          {match.delay_reason && match.status === 'UPCOMING' && (
            <span className="px-2 py-0.5 rounded-md bg-sky-950/70 text-sky-300 border border-sky-700/60 font-bold text-[10px] flex items-center gap-1 animate-pulse">
              <CloudRain className="w-3 h-3 text-sky-400" />
              DELAYED
            </span>
          )}

          {match.status === 'COMPLETED' ? (
            <span className="px-2 py-0.5 rounded-md bg-emerald-950/60 text-emerald-400 border border-emerald-800/60 font-bold text-[10px] flex items-center gap-1">
              <Trophy className="w-3 h-3" />
              COMPLETED
            </span>
          ) : match.status === 'IN_PROGRESS' || match.status === 'LIVE' || match.status === 'TOSS_COMPLETED' ? (
            <span className="px-2 py-0.5 rounded-md bg-amber-950/60 text-amber-400 border border-amber-800/60 font-bold text-[10px] flex items-center gap-1 animate-pulse">
              LIVE IN PLAY
            </span>
          ) : isLockedPendingToday ? (
            <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/30 font-bold text-[10px] flex items-center gap-1">
              <Lock className="w-3 h-3" />
              LOCKED
            </span>
          ) : (
            <CountdownTimer
              tossTimeUtc={match.toss_time_utc}
              onExpire={() => setTossExpired(true)}
            />
          )}

          <button
            onClick={handleShareClash}
            title="Share this clash on WhatsApp"
            className="p-1 text-slate-400 hover:text-amber-400 active:scale-95 transition-all"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Teams Showdown */}
      <div className="py-4 flex items-center justify-between">
        {/* Team 1 */}
        <div className="flex-1 flex flex-col items-center text-center">
          <div
            className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center mb-1.5 shadow-md p-2"
            style={{
              backgroundColor: `${team1Info.color || '#3B82F6'}20`,
              border: `1px solid ${team1Info.color || '#3B82F6'}40`
            }}
          >
            <span
              className="font-display text-xl font-black tracking-wider"
              style={{ color: team1Info.color || '#FFF' }}
            >
              {team1Short}
            </span>
          </div>
          <span className="text-xs font-bold text-white max-w-[100px] truncate">
            {team1Name}
          </span>
          {match.winner_team &&
            (match.winner_team === team1Name || match.winner_team === team1Short) && (
              <span className="mt-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[9px] font-black">
                WINNER 🏆
              </span>
            )}
        </div>

        {/* VS Badge & Toss Time */}
        <div className="px-2 flex flex-col items-center justify-center shrink-0">
          <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-display font-black text-amber-400 text-xs shadow-inner">
            VS
          </div>
          <div className="flex items-center gap-1 text-[10px] text-slate-400 mt-1 font-mono">
            <Clock className="w-2.5 h-2.5 text-slate-400" />
            <span>{formatTossTime(match.toss_time_utc)}</span>
          </div>
        </div>

        {/* Team 2 */}
        <div className="flex-1 flex flex-col items-center text-center">
          <div
            className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center mb-1.5 shadow-md p-2"
            style={{
              backgroundColor: `${team2Info.color || '#EC1C24'}20`,
              border: `1px solid ${team2Info.color || '#EC1C24'}40`
            }}
          >
            <span
              className="font-display text-xl font-black tracking-wider"
              style={{ color: team2Info.color || '#FFF' }}
            >
              {team2Short}
            </span>
          </div>
          <span className="text-xs font-bold text-white max-w-[100px] truncate">
            {team2Name}
          </span>
          {match.winner_team &&
            (match.winner_team === team2Name || match.winner_team === team2Short) && (
              <span className="mt-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[9px] font-black">
                WINNER 🏆
              </span>
            )}
        </div>
      </div>

      {/* Match Details & Venue */}
      <div className="flex items-center justify-between text-[11px] text-slate-400 py-1.5 px-2.5 bg-slate-900/60 rounded-lg border border-slate-800/80 mb-3">
        <div className="flex items-center gap-1 truncate max-w-[60%]">
          <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
          <span className="truncate">{match.venue || 'IPL Stadium'}</span>
        </div>
        <div className="flex items-center gap-1 text-slate-300 shrink-0">
          <Coins className="w-3 h-3 text-amber-400" />
          <span>{minPoints} - {maxPoints} pts</span>
        </div>
      </div>

      {/* Weather Delay Notice if delayed */}
      {match.delay_reason && match.status === 'UPCOMING' && (
        <div className="mb-3 p-2.5 bg-sky-950/40 border border-sky-500/40 rounded-xl flex items-center justify-between text-xs text-sky-300 shadow-sm">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-sky-500/10 border border-sky-500/30 flex items-center justify-center shrink-0">
              <CloudRain className="w-3.5 h-3.5 text-sky-400 animate-pulse" />
            </div>
            <div>
              <strong className="text-sky-300 text-xs block font-bold">Toss Delayed (Weather)</strong>
              <span className="text-slate-400 text-[10px] block">{match.delay_reason}</span>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-300 text-[9px] font-mono font-bold border border-sky-500/30">
            {formatTossTime(match.toss_time_utc)}
          </span>
        </div>
      )}

      {/* User's Prediction Status (If exists) */}
      {userPred ? (
        userPred.status === 'MISSED' ? (
          <div className="mb-3 p-2 bg-red-950/40 border border-red-500/40 rounded-lg flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
              <div>
                <strong className="text-red-300 text-xs">Bet is not placed</strong>
                <span className="text-slate-400 text-[10px] block">Toss deadline passed</span>
              </div>
            </div>
            <span className="font-mono font-bold text-red-400 text-xs">
              -{userPred.points || minPoints} pts deducted
            </span>
          </div>
        ) : (
          <div className="mb-3 p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5">
              <CheckCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <div>
                <span className="text-slate-400 text-[11px]">Pick: </span>
                <strong className="text-white text-xs">{userPred.predicted_team}</strong>
              </div>
            </div>
            <span className="font-mono font-bold text-amber-400 text-xs">
              {userPred.is_card ? '🃏 POWER CARD' : `${userPred.predicted_amount || userPred.points} pts`}
            </span>
          </div>
        )
      ) : isLockedPendingToday ? (
        <div className="mb-3 p-2.5 bg-slate-900/90 border border-amber-500/30 rounded-xl flex items-center justify-between text-xs shadow-sm">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <div>
              <strong className="text-amber-300 text-xs block font-bold">Predictions Locked</strong>
              <span className="text-slate-400 text-[10px] block">Opens after today's match is completed</span>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 text-[9px] font-black border border-amber-500/20 tracking-wider">
            NEXT DAY
          </span>
        </div>
      ) : isClosed ? (
        <div className="mb-3 p-2 bg-red-950/40 border border-red-500/40 rounded-lg flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            <div>
              <strong className="text-red-300 text-xs">Bet is not placed</strong>
              <span className="text-slate-400 text-[10px] block">Toss deadline passed</span>
            </div>
          </div>
          <span className="font-mono font-bold text-red-400 text-xs">
            -{minPoints} pts deducted
          </span>
        </div>
      ) : null}

      {/* Action CTA */}
      <div>
        {userPred && userPred.status !== 'MISSED' ? (
          isClosed ? (
            <button
              disabled
              className="w-full py-2 px-3 rounded-lg bg-slate-800 text-slate-400 font-bold text-xs border border-slate-700/60 flex items-center justify-center gap-1.5 cursor-not-allowed"
            >
              <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
              <span>Prediction Locked (Toss Passed)</span>
            </button>
          ) : (
            <button
              onClick={handlePredictClick}
              className="w-full py-2.5 px-3 rounded-lg font-black text-xs bg-slate-800/90 hover:bg-slate-700 text-amber-400 border border-amber-500/50 hover:border-amber-400 shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5 text-amber-400" />
              <span>Change Pick / Edit Prediction</span>
            </button>
          )
        ) : isLockedPendingToday ? (
          <button
            disabled
            className="w-full py-2.5 px-3 rounded-lg bg-slate-800/80 text-amber-400/90 font-bold text-xs border border-amber-500/30 cursor-not-allowed flex items-center justify-center gap-1.5 shadow-inner"
          >
            <Lock className="w-3.5 h-3.5 text-amber-400" />
            <span>Locked Until Today's Match Ends</span>
          </button>
        ) : isClosed || (userPred && userPred.status === 'MISSED') ? (
          <button
            disabled
            className="w-full py-2 px-3 rounded-lg bg-red-950/30 text-red-400 font-semibold text-xs border border-red-900/40 cursor-not-allowed flex items-center justify-center gap-1.5"
          >
            <AlertTriangle className="w-3 h-3 text-red-400" />
            <span>Bet is not placed</span>
          </button>
        ) : (
          <button
            onClick={handlePredictClick}
            className="w-full py-2 px-3 rounded-lg font-black text-xs bg-gradient-to-r from-amber-500 via-amber-400 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black shadow-md shadow-amber-500/20 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5"
          >
            <span>Predict Outcome Now</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Internal Modal if not using external handler */}
      {modalOpen && (
        <PredictionModal
          match={match}
          existingPrediction={userPred}
          onClose={() => setModalOpen(false)}
          onSuccess={(res) => {
            if (onPredictionSuccess) onPredictionSuccess(match.id, res);
          }}
        />
      )}
    </div>
  );
}

export default MatchCard;
