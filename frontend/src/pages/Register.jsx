import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Compass, Lock, Mail, User, ArrowRight, Clock, WifiOff, QrCode } from 'lucide-react';
import useAuthStore from '../store/authStore.js';

export function Register() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState('');
  const { register, isLoading, error } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const fromLocation = location.state?.from;
  const redirectTo = fromLocation?.pathname
    ? `${fromLocation.pathname}${fromLocation.search || ''}`
    : '/dashboard';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');
    try {
      await register(name, email, password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setLocalError(err.message || 'Registration failed.');
    }
  };

  return (
    <div className="min-h-[100dvh] lg:grid lg:grid-cols-2 bg-white">
      {/* Left Brand Panel (Desktop) */}
      <div className="hidden lg:flex flex-col justify-between p-12 bg-[#F8F9FA] border-r border-[#E8EAED]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#1A73E8] text-white flex items-center justify-center">
            <Compass className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <span className="font-display text-xl font-semibold text-[#202124]">
            Group<span className="text-[#1A73E8]">Route</span>
          </span>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="font-display text-3xl font-semibold text-[#202124] leading-tight">
            Built for road trips with friends and family.
          </h1>

          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-[#E8F0FE] text-[#1A73E8] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-[#202124]">Live Convoy ETA</p>
                <p className="text-xs text-[#5F6368] mt-0.5">Real-time arrival countdowns based on actual road polylines.</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-[#E6F4EA] text-[#188038] flex items-center justify-center shrink-0">
                <WifiOff className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-[#202124]">Offline GPS Sync</p>
                <p className="text-xs text-[#5F6368] mt-0.5">Never lose route tracking through mountain tunnels or weak coverage.</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-[#FEF7E0] text-[#E37400] flex items-center justify-center shrink-0">
                <QrCode className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-[#202124]">Instant QR Join</p>
                <p className="text-xs text-[#5F6368] mt-0.5">Invite co-travelers with one tap or a quick phone scan.</p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-[#80868B]">Real-Time Group Travel & Location Intelligence</p>
      </div>

      {/* Right Auth Form */}
      <div className="flex items-center justify-center p-5 sm:p-10 min-h-[100dvh]">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-2.5 justify-center">
            <div className="w-9 h-9 rounded-xl bg-[#1A73E8] text-white flex items-center justify-center">
              <Compass className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <span className="font-display text-xl font-semibold text-[#202124]">
              Group<span className="text-[#1A73E8]">Route</span>
            </span>
          </div>

          <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#E8EAED] shadow-gmap-sm">
            <h2 className="font-display text-xl font-semibold text-[#202124] mb-1">Create account</h2>
            <p className="text-xs text-[#5F6368] mb-5">Get started with live group convoy tracking</p>

            {(localError || error) && (
              <div className="mb-4 p-3 rounded-xl bg-[#FCE8E6] text-[#D93025] text-xs font-medium">
                {localError || error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#5F6368] mb-1.5">Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#80868B] absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Rahul Sharma"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-[#E8EAED] text-[#202124] placeholder-[#80868B] text-base sm:text-sm focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5F6368] mb-1.5">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#80868B] absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="rahul@example.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-[#E8EAED] text-[#202124] placeholder-[#80868B] text-base sm:text-sm focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5F6368] mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#80868B] absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-[#E8EAED] text-[#202124] placeholder-[#80868B] text-base sm:text-sm focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[44px] py-2.5 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <span>{isLoading ? 'Creating account…' : 'Get started'}</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </form>

            <div className="mt-5 text-center text-xs text-[#5F6368]">
              Already have an account?{' '}
              <Link to="/login" state={location.state} className="text-[#1A73E8] font-medium hover:underline">
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Register;
