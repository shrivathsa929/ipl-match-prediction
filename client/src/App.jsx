import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ProtectedRoute, AdminRoute } from './components/ProtectedRoute';

// Pages
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { UserDashboard } from './pages/UserDashboard';
import { MatchesPage } from './pages/MatchesPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { PredictionHistoryPage } from './pages/PredictionHistoryPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminDashboard } from './pages/AdminDashboard';
import { AdminBalanceManagement } from './pages/AdminBalanceManagement';
import { AdminMatchManagement } from './pages/AdminMatchManagement';
import { AdminPredictionManagement } from './pages/AdminPredictionManagement';
import { AdminAuditLogs } from './pages/AdminAuditLogs';

export const App = () => {
  return (
    <div className="min-h-screen bg-[#030712] flex justify-center text-slate-100 selection:bg-amber-500 selection:text-black">
      {/* Mobile-Only Phone Frame Container */}
      <div className="w-full max-w-md min-h-screen bg-[#080C15] sm:border-x sm:border-slate-800/80 sm:shadow-2xl sm:shadow-amber-500/5 flex flex-col relative pb-16">
        <Navbar />

        <main className="flex-1 px-4 pt-4 pb-6 overflow-y-auto">
          <Routes>
            {/* Public / Auth Routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />

            {/* User Protected Routes */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <UserDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/matches"
              element={
                <ProtectedRoute>
                  <MatchesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/leaderboard"
              element={
                <ProtectedRoute>
                  <LeaderboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/history"
              element={
                <ProtectedRoute>
                  <PredictionHistoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />

            {/* Admin Protected Routes */}
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminDashboard />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/dashboard"
              element={
                <AdminRoute>
                  <AdminDashboard />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/balances"
              element={
                <AdminRoute>
                  <AdminBalanceManagement />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/matches"
              element={
                <AdminRoute>
                  <AdminMatchManagement />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/predictions"
              element={
                <AdminRoute>
                  <AdminPredictionManagement />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/audit-logs"
              element={
                <AdminRoute>
                  <AdminAuditLogs />
                </AdminRoute>
              }
            />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        <Footer />

        {/* Fixed Mobile Bottom Navigation Bar */}
        <MobileBottomNav />
      </div>
    </div>
  );
};

export default App;
