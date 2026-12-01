import React, { useEffect, Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import useAuthStore from './store/authStore.js';

import Navbar from './components/common/Navbar.jsx';

const Login = lazy(() => import('./pages/Login.jsx'));
const Register = lazy(() => import('./pages/Register.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const GroupDetails = lazy(() => import('./pages/GroupDetails.jsx'));
const CreateTrip = lazy(() => import('./pages/CreateTrip.jsx'));
const TripDashboard = lazy(() => import('./pages/TripDashboard.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const TripHistory = lazy(() => import('./pages/TripHistory.jsx'));

function PageSkeleton() {
  return (
    <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5 animate-pulse">
      <div className="h-10 w-64 rounded-full bg-[#E8EAED]" />
      <div className="h-56 w-full rounded-2xl bg-[#F1F3F4]" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="h-32 rounded-2xl bg-[#F1F3F4]" />
        <div className="h-32 rounded-2xl bg-[#F1F3F4]" />
      </div>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, isLoading } = useAuthStore();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8f9fa] text-[#5f6368]">
        <div className="w-8 h-8 border-4 border-[#1a73e8] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}

function AppShell() {
  const location = useLocation();
  const isLiveTripRoute = /^\/trips\/[^/]+$/.test(location.pathname) && location.pathname !== '/trips/new' && location.pathname !== '/trips/history';

  return (
    <div className="min-h-screen bg-[#f1f3f4] text-[#202124] flex flex-col font-sans relative">
      {/* Optional Faint Map Texture Background */}
      <div className="absolute inset-0 z-0 pointer-events-none opacity-[0.03]" style={{ backgroundImage: 'radial-gradient(#202124 1px, transparent 1px)', backgroundSize: '32px 32px' }}></div>
      
      <div className="relative z-10 flex flex-col min-h-screen">
        <Navbar />
        <main className={`flex-1 ${isLiveTripRoute ? 'pb-0' : 'pb-16 md:pb-0'}`}>
          <Suspense fallback={<PageSkeleton />}>
          <Routes>
            {/* Public Routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />

            {/* Protected Routes */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups/:groupId"
              element={
                <ProtectedRoute>
                  <GroupDetails />
                </ProtectedRoute>
              }
            />
            <Route
              path="/trips/new"
              element={
                <ProtectedRoute>
                  <CreateTrip />
                </ProtectedRoute>
              }
            />
            <Route
              path="/trips/history"
              element={
                <ProtectedRoute>
                  <TripHistory />
                </ProtectedRoute>
              }
            />
            <Route
              path="/trips/:tripId"
              element={
                <ProtectedRoute>
                  <TripDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <Settings />
                </ProtectedRoute>
              }
            />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export function App() {
  const { initAuth } = useAuthStore();

  useEffect(() => {
    initAuth();
  }, []);

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AppShell />
    </BrowserRouter>
  );
}

export default App;
