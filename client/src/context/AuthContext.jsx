import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';

const AuthContext = createContext({});

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [balance, setBalance] = useState(0);
  const [balanceStats, setBalanceStats] = useState({ total_won: 0, total_lost: 0 });
  const [cardsData, setCardsData] = useState({
    cards_used: 0,
    total_cards_allowed: 2,
    cards_remaining: 2
  });
  const [currentSeason, setCurrentSeason] = useState(2027);
  const [loading, setLoading] = useState(true);

  // Fetch active season from backend
  const fetchActiveSeason = async () => {
    try {
      const res = await fetch('/api/matches/season');
      if (res.ok) {
        const d = await res.json();
        if (d?.current_season) {
          setCurrentSeason(parseInt(d.current_season, 10));
        }
      }
    } catch {}
  };

  // Fetch profile, balance and card information
  const fetchUserData = async (userId) => {
    if (!userId) return;
    try {
      // 1. Fetch profile
      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (profileData) {
        setProfile(profileData);
      }

      // 2. Fetch fresh balance and cards data from backend API
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token;
        if (token) {
          const res = await fetch('/api/balance', {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (res.ok) {
            const bData = await res.json();
            setBalance(bData.balance ?? 0);
            setBalanceStats({
              total_won: bData.total_won ?? 0,
              total_lost: bData.total_lost ?? 0
            });
            setCardsData({
              cards_used: bData.cards_used ?? 0,
              total_cards_allowed: bData.total_cards_allowed ?? 2,
              cards_remaining: bData.cards_remaining ?? 2
            });
            return;
          }
        }
      } catch (apiErr) {
        console.warn('API /api/balance fetch fallback to direct query');
      }

      // Direct fallback
      const { data: balanceData } = await supabase
        .from('user_balances')
        .select('balance, total_won, total_lost')
        .eq('user_id', userId)
        .single();

      if (balanceData) {
        setBalance(balanceData.balance ?? 0);
        setBalanceStats({
          total_won: balanceData.total_won ?? 0,
          total_lost: balanceData.total_lost ?? 0
        });
      }
    } catch (err) {
      console.error('Error fetching user profile and balance:', err);
    }
  };

  useEffect(() => {
    // Fetch active tournament season
    fetchActiveSeason();

    // Check initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchUserData(session.user.id);
      }
      setLoading(false);
    });

    // Listen for auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        await fetchUserData(session.user.id);
      } else {
        setProfile(null);
        setBalance(0);
        setCardsData({ cards_used: 0, total_cards_allowed: 2, cards_remaining: 2 });
      }
      setLoading(false);
    });

    return () => {
      subscription?.unsubscribe();
    };
  }, []);

  // Sign up
  const register = async ({ fullName, username, email, password }) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          username: username.toLowerCase().trim()
        }
      }
    });

    if (error) throw error;
    if (data?.user) {
      await fetchUserData(data.user.id);
    }
    return data;
  };

  // Sign in
  const login = async ({ email, password }) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });
    if (error) throw error;
    if (data?.user) {
      await fetchUserData(data.user.id);
    }
    return data;
  };

  // Sign out
  const logout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) console.error('Sign out error:', error);
    setUser(null);
    setProfile(null);
    setBalance(0);
    setCardsData({ cards_used: 0, total_cards_allowed: 2, cards_remaining: 2 });
  };

  // Refresh balance
  const refreshBalance = async () => {
    if (user?.id) {
      await fetchUserData(user.id);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAdmin: profile?.is_admin === true,
        balance,
        balanceStats,
        cardsData,
        currentSeason,
        setCurrentSeason,
        loading,
        login,
        register,
        logout,
        refreshBalance
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

export default AuthContext;
