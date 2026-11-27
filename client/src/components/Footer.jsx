import React, { useState, useEffect } from 'react';
import { Clock, ShieldCheck, Info } from 'lucide-react';

export function Footer() {
  const [currentIstTime, setCurrentIstTime] = useState('');

  useEffect(() => {
    const updateTime = () => {
      setCurrentIstTime(
        new Date().toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true
        })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <footer className="mt-auto pt-6 pb-2 border-t border-slate-900/80 px-2 text-slate-500 text-center">
      {/* Disclaimer */}
      <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/60 text-[10px] text-slate-400 space-y-1">
        <div className="flex items-center justify-center gap-1 text-cyan-400 font-bold uppercase tracking-wider">
          <Info className="w-3 h-3" />
          <span>100% Free Virtual Points Game</span>
        </div>
        <p className="leading-tight">
          All balances are virtual points for entertainment with no real cash value. No deposits, withdrawals, or prizes.
        </p>
      </div>

      {/* IST Time Pill */}
      <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-400 font-mono mt-3">
        <Clock className="w-3 h-3 text-amber-400 animate-pulse" />
        <span>Server IST:</span>
        <span className="text-amber-400 font-bold">{currentIstTime || '07:30 PM'}</span>
      </div>

      <p className="text-[9px] text-slate-600 mt-2">
        © {new Date().getFullYear()} IPL Match Predictor Arena. Fan Edition.
      </p>
    </footer>
  );
}

export default Footer;
