import React, { useState, useEffect } from 'react';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { getTimeRemaining } from '../utils/time';

export default function CountdownTimer({ tossTimeUtc, onExpire }) {
  const [timeLeft, setTimeLeft] = useState(getTimeRemaining(tossTimeUtc));

  useEffect(() => {
    const timer = setInterval(() => {
      const remaining = getTimeRemaining(tossTimeUtc);
      setTimeLeft(remaining);
      if (remaining.isPast && onExpire) {
        onExpire();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [tossTimeUtc, onExpire]);

  if (timeLeft.isPast) {
    return (
      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-950/60 border border-rose-800/60 text-rose-400 text-xs font-semibold">
        <AlertTriangle className="w-3.5 h-3.5" />
        <span>TOSS CLOSED</span>
      </div>
    );
  }

  const isUrgent = timeLeft.hours === 0 && timeLeft.minutes < 15;

  return (
    <div className={`flex items-center gap-1.5 px-3 py-1 rounded-lg border font-mono text-xs ${
      isUrgent
        ? 'bg-amber-950/80 border-amber-600/80 text-amber-300 animate-pulse'
        : 'bg-slate-900/80 border-slate-700/60 text-cyan-300'
    }`}>
      <Clock className="w-3.5 h-3.5 text-cyan-400" />
      <span className="font-semibold tracking-wider">
        {String(timeLeft.hours).padStart(2, '0')}:
        {String(timeLeft.minutes).padStart(2, '0')}:
        {String(timeLeft.seconds).padStart(2, '0')}
      </span>
      <span className="text-[10px] text-slate-400 font-sans">to toss</span>
    </div>
  );
}
