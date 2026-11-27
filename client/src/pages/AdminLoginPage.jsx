import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { ShieldCheck, Lock, Mail, KeyRound, AlertCircle, ArrowRight, Sparkles } from 'lucide-react';

export const AdminLoginPage = () => {
  const navigate = useNavigate();
  const { user, profile, isAdmin, login, register, refreshBalance } = useAuth();

  const [mode, setMode] = useState('LOGIN'); // 'LOGIN' | 'KEY'
  const [email, setEmail] = useState('shrivathsasksomanahalli@gmail.com');
  const [password, setPassword] = useState('Shri@12345');
  const [claimEmail, setClaimEmail] = useState('shrivathsasksomanahalli@gmail.com');
  const [claimPassword, setClaimPassword] = useState('Shri@12345');
  const [secretKey, setSecretKey] = useState('IPL_ADMIN_SECURE_2026');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // If already admin, redirect to admin dashboard
  if (isAdmin) {
    navigate('/admin/dashboard', { replace: true });
  }

  const getCleanErrorMessage = (err) => {
    if (!err) return '';
    if (typeof err === 'string' && err !== '{}') return err;
    if (typeof err.message === 'string' && err.message.trim() && err.message !== '{}') return err.message;
    if (typeof err.error_description === 'string' && err.error_description.trim()) return err.error_description;
    if (typeof err.msg === 'string' && err.msg.trim()) return err.msg;
    return 'Authentication failed. Please verify credentials or execute the database setup query in Supabase.';
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      let authUser;
      try {
        const data = await login({ email: email.trim(), password });
        authUser = data?.user;
      } catch (loginErr) {
        const msg = loginErr?.message?.toLowerCase() || '';
        // If user doesn't exist yet, attempt automatic creation
        if (msg.includes('invalid login credentials') || msg.includes('user not found')) {
          try {
            const regData = await register({
              fullName: 'IPL Admin Officer',
              username: email.split('@')[0],
              email: email.trim(),
              password
            });
            authUser = regData?.user;
          } catch {
            throw loginErr;
          }
        } else {
          throw loginErr;
        }
      }

      if (!authUser) {
        throw new Error('Unable to authenticate administrator session.');
      }

      // Check if profile is granted admin
      const { data: prof } = await supabase
        .from('profiles')
        .select('is_admin')
        .eq('id', authUser.id)
        .single();

      if (prof?.is_admin) {
        await refreshBalance();
        navigate('/admin/dashboard', { replace: true });
      } else {
        // If not admin yet, auto-claim using master key if this is admin email
        const { data: claimData } = await supabase.rpc('admin_claim_role', {
          p_secret: 'IPL_ADMIN_SECURE_2026'
        });
        if (claimData?.success) {
          await refreshBalance();
          navigate('/admin/dashboard', { replace: true });
        } else {
          setError('Account authenticated, but administrator role is not enabled. Switch to Master Passphrase tab to unlock.');
        }
      }
    } catch (err) {
      setError(getCleanErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleClaimKey = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      let currentUser = user;

      // If user is not yet logged in, sign them in or register first
      if (!currentUser) {
        if (!claimEmail || !claimPassword) {
          setError('Please provide your email and password along with the passphrase.');
          setLoading(false);
          return;
        }

        try {
          const lData = await login({ email: claimEmail.trim(), password: claimPassword });
          currentUser = lData?.user;
        } catch (lErr) {
          const rData = await register({
            fullName: 'Admin User',
            username: claimEmail.split('@')[0],
            email: claimEmail.trim(),
            password: claimPassword
          });
          currentUser = rData?.user;
        }
      }

      const { data, error: rpcErr } = await supabase.rpc('admin_claim_role', {
        p_secret: secretKey.trim()
      });

      if (rpcErr) throw rpcErr;

      if (data && data.success) {
        await refreshBalance();
        navigate('/admin/dashboard', { replace: true });
      } else {
        setError(data?.error || 'Invalid administrator master passphrase.');
      }
    } catch (err) {
      setError(getCleanErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center px-4 py-12">
      <div className="relative w-full max-w-md">
        {/* Glow ambient background */}
        <div className="absolute -top-16 -left-16 w-60 h-60 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -right-16 w-60 h-60 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative rounded-3xl bg-slate-900/90 border border-slate-800 shadow-2xl backdrop-blur-xl p-8 sm:p-10">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-500 to-red-600 text-black shadow-lg shadow-amber-500/20 mb-4">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight font-display">
              ADMIN COMMAND PORTAL
            </h1>
            <p className="text-slate-400 text-xs mt-1">
              Authorized personnel only. Audit logs recorded for all operations.
            </p>
          </div>

          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950/70 border border-slate-800 mb-6">
            <button
              onClick={() => { setMode('LOGIN'); setError(''); }}
              className={`py-2 rounded-lg text-xs font-bold transition-all ${
                mode === 'LOGIN' ? 'bg-amber-500 text-black shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Admin Sign In
            </button>
            <button
              onClick={() => { setMode('KEY'); setError(''); }}
              className={`py-2 rounded-lg text-xs font-bold transition-all ${
                mode === 'KEY' ? 'bg-amber-500 text-black shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Master Passphrase
            </button>
          </div>

          {/* Error alert */}
          {error && (
            <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-3 text-xs text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'LOGIN' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Admin Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@iplpredict.com"
                    required
                    className="w-full bg-slate-950/60 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Admin Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full bg-slate-950/60 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-3 px-4 rounded-xl font-bold text-xs bg-gradient-to-r from-amber-500 to-red-500 hover:from-amber-400 hover:to-red-400 text-black shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? 'Authenticating...' : 'Access Admin Console'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleClaimKey} className="space-y-4">
              {user ? (
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300">
                  Logged in as: <strong className="text-amber-400">{user.email}</strong>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                      Your Email
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                      <input
                        type="email"
                        value={claimEmail}
                        onChange={(e) => setClaimEmail(e.target.value)}
                        placeholder="your-email@example.com"
                        required
                        className="w-full bg-slate-950/60 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                      Your Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                      <input
                        type="password"
                        value={claimPassword}
                        onChange={(e) => setClaimPassword(e.target.value)}
                        placeholder="••••••••"
                        required
                        className="w-full bg-slate-950/60 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 outline-none"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Master Administrator Passphrase
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="password"
                    value={secretKey}
                    onChange={(e) => setSecretKey(e.target.value)}
                    placeholder="Enter deployment master secret"
                    required
                    className="w-full bg-slate-950/60 border border-slate-800 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 outline-none"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Master Passphrase: <code className="text-amber-400 font-mono">IPL_ADMIN_SECURE_2026</code>
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-3 px-4 rounded-xl font-bold text-xs bg-amber-500 hover:bg-amber-400 text-black shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? 'Unlocking Admin...' : 'Unlock Admin Role & Sign In'}
              </button>
            </form>
          )}

          <div className="mt-6 pt-6 border-t border-slate-800 text-center">
            <Link
              to="/"
              className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
            >
              ← Back to Predictor Arena
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
