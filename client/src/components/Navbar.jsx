import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  Trophy,
  Coins,
  Share2,
  RefreshCw,
  Shield,
  LogOut,
  User,
  Menu,
  X
} from 'lucide-react';
import { ShareModal } from './ShareModal';

export function Navbar() {
  const { user, profile, isAdmin, balance, logout, refreshBalance, currentSeason } = useAuth();
  const [shareOpen, setShareOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await refreshBalance();
    setTimeout(() => setIsRefreshing(false), 600);
  };

  return (
    <>
      <nav className="sticky top-0 z-40 bg-[#080C15]/95 backdrop-blur-md border-b border-slate-800/80 px-3 py-2.5">
        <div className="flex items-center justify-between">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 group shrink-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-amber-600 via-amber-500 to-yellow-400 p-[1px] shadow-sm">
              <div className="w-full h-full bg-[#080C15] rounded-[7px] flex items-center justify-center">
                <Trophy className="w-4 h-4 text-amber-400" />
              </div>
            </div>
            <div>
              <div className="font-heading text-sm font-black tracking-wider text-white leading-none">
                IPL<span className="text-amber-400">PREDICT</span>
              </div>
              <span className="text-[9px] font-semibold tracking-wider text-emerald-400 leading-none">
                ● {currentSeason || 2027} LIVE
              </span>
            </div>
          </Link>

          {/* Right Controls */}
          {user ? (
            <div className="flex items-center gap-1.5">
              {/* Virtual Points Balance Pill */}
              <button
                onClick={handleManualRefresh}
                title="Tap to refresh balance"
                className="flex items-center gap-1.5 bg-slate-900/90 active:bg-slate-800 px-2.5 py-1 rounded-full border border-amber-500/30 text-amber-400 shadow-sm transition-all"
              >
                <Coins className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="text-xs font-black tracking-tight">
                  {(balance || 0).toLocaleString('en-IN')}
                </span>
                <RefreshCw
                  className={`w-3 h-3 text-slate-400 ml-0.5 ${
                    isRefreshing ? 'animate-spin text-amber-400' : ''
                  }`}
                />
              </button>

              {/* Share Button */}
              <button
                onClick={() => setShareOpen(true)}
                title="Share Game"
                className="p-1.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20 active:scale-95 transition-all"
              >
                <Share2 className="w-4 h-4" />
              </button>

              {/* Admin Badge if Admin */}
              {isAdmin && (
                <Link
                  to="/admin"
                  title="Admin Dashboard"
                  className="p-1.5 rounded-full bg-purple-500/15 text-purple-400 border border-purple-500/30 hover:bg-purple-500/25 transition-all"
                >
                  <Shield className="w-4 h-4" />
                </Link>
              )}

              {/* Mobile Menu Dropdown Toggle */}
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="px-2.5 py-1 text-xs font-semibold text-slate-300 hover:text-white rounded-lg"
              >
                Login
              </Link>
              <Link
                to="/register"
                className="px-3 py-1 text-xs font-bold text-black bg-amber-400 hover:bg-amber-300 rounded-lg shadow-sm"
              >
                Register
              </Link>
            </div>
          )}
        </div>

        {/* Dropdown Menu when hamburger clicked */}
        {mobileMenuOpen && user && (
          <div className="mt-2.5 pt-2.5 border-t border-slate-800 space-y-1.5 animate-fadeIn">
            <div className="px-2 py-1.5 rounded-lg bg-slate-900/60 border border-slate-800/80 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-white block">{profile?.full_name || 'Predictor'}</span>
                <span className="text-slate-400 text-[11px]">@{profile?.username || 'user'}</span>
              </div>
              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 text-[10px] font-bold">
                100% Free Play
              </span>
            </div>

            <Link
              to="/leaderboard"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:bg-slate-800/60"
            >
              <span>🏆 Competition Leaderboard</span>
              <span className="text-[10px] text-amber-400">View Rank</span>
            </Link>

            <Link
              to="/profile"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:bg-slate-800/60"
            >
              <span>👤 My Account & Points Ledger</span>
            </Link>

            {isAdmin && (
              <Link
                to="/admin"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-purple-300 bg-purple-950/30 border border-purple-800/40"
              >
                <span>🛡️ Administrator Portal</span>
              </Link>
            )}

            <button
              onClick={() => {
                setMobileMenuOpen(false);
                setShareOpen(true);
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-amber-400 hover:bg-amber-500/10 text-left"
            >
              <span>📢 Invite Friends (Share Link)</span>
            </button>

            <button
              onClick={() => {
                setMobileMenuOpen(false);
                handleLogout();
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-950/20 text-left"
            >
              <span>🚪 Logout</span>
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </nav>

      {/* Share Modal Dialog */}
      <ShareModal isOpen={shareOpen} onClose={() => setShareOpen(false)} />
    </>
  );
}

export default Navbar;
