import React from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Compass, MapPin, LogOut, LayoutDashboard, PlusCircle, History, Settings as SettingsIcon } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import useAuthStore from '../../store/authStore.js';
import useTripStore from '../../store/tripStore.js';
import MonogramAvatar from './MonogramAvatar.jsx';

export function Navbar() {
  const { user, logout, isAuthenticated } = useAuthStore(
    useShallow((s) => ({ user: s.user, logout: s.logout, isAuthenticated: s.isAuthenticated }))
  );
  const { connectionStatus, tripName, offlineQueueCount } = useTripStore(
    useShallow((s) => ({
      connectionStatus: s.connectionStatus,
      tripName: s.trip?.name,
      offlineQueueCount: s.offlineQueueCount
    }))
  );
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (!isAuthenticated) return null;

  const isLiveTripView =
    location.pathname.startsWith('/trips/') &&
    location.pathname !== '/trips/new' &&
    location.pathname !== '/trips/history';

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
    { to: '/trips/history', label: 'History', Icon: History },
    { to: '/settings', label: 'Settings', Icon: SettingsIcon }
  ];

  const mobileNavItems = [
    { to: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
    { to: '/trips/new', label: 'Plan Trip', Icon: PlusCircle },
    { to: '/trips/history', label: 'History', Icon: History },
    { to: '/settings', label: 'Settings', Icon: SettingsIcon }
  ];

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-white border-b border-[#E8EAED]">
        <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          {/* Brand Logo & Active Trip Context */}
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/dashboard" className="flex items-center gap-2 shrink-0 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#1A73E8] flex items-center justify-center text-white">
                <Compass className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </div>
              <span className="font-display text-base sm:text-lg font-semibold tracking-tight text-[#202124]">
                Group<span className="text-[#1A73E8]">Route</span>
              </span>
            </Link>

            {tripName && isLiveTripView && (
              <div className="hidden md:flex items-center gap-1.5 pl-3 border-l border-[#E8EAED] text-xs text-[#5F6368] min-w-0">
                <MapPin className="w-3.5 h-3.5 text-[#1A73E8] shrink-0" strokeWidth={1.75} />
                <span className="font-medium truncate max-w-[220px]">{tripName}</span>
              </div>
            )}
          </div>

          {/* Center/Right Desktop Nav + Status + Profile */}
          <div className="flex items-center gap-3 sm:gap-5 shrink-0">
            <nav className="hidden md:flex items-center gap-1">
              {navItems.map(({ to, label }) => {
                const active = location.pathname === to;
                return (
                  <Link
                    key={to}
                    to={to}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#E8F0FE] text-[#1A73E8]'
                        : 'text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4]'
                    }`}
                  >
                    {label}
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {/* Socket Connection / Offline Queue Pill */}
              <div
                className={`items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium tabular-nums ${
                  offlineQueueCount > 0 || connectionStatus !== 'connected'
                    ? 'flex text-[#E37400] border-[#FEEFC3] bg-[#FEF7E0]'
                    : 'hidden sm:flex bg-[#F8F9FA] border-[#E8EAED] text-[#5F6368]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    offlineQueueCount > 0
                      ? 'bg-[#E37400] animate-pulse'
                      : connectionStatus === 'connected'
                      ? 'bg-[#188038]'
                      : 'bg-[#E37400] animate-pulse'
                  }`}
                />
                <span className="capitalize">
                  {offlineQueueCount > 0 ? `Offline · ${offlineQueueCount} queued` : connectionStatus}
                </span>
              </div>

              {/* User Profile */}
              <div className="flex items-center gap-2 pl-2 sm:pl-3 border-l border-[#E8EAED]">
                <MonogramAvatar name={user?.name || 'User'} size="sm" />
                <div className="hidden lg:block text-left">
                  <p className="text-xs font-medium text-[#202124] leading-tight truncate max-w-[120px]">{user?.name}</p>
                  <p className="text-[11px] text-[#5F6368] leading-tight truncate max-w-[120px]">{user?.email}</p>
                </div>

                <button
                  type="button"
                  onClick={handleLogout}
                  title="Logout"
                  aria-label="Logout"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:text-[#D93025] hover:bg-[#FCE8E6] transition-colors"
                >
                  <LogOut className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (hidden on active live TripDashboard) */}
      {!isLiveTripView && (
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-white border-t border-[#E8EAED] pb-[env(safe-area-inset-bottom,0px)]"
        >
          <div className="grid grid-cols-4 h-14">
            {mobileNavItems.map(({ to, label, Icon }) => {
              const active = location.pathname === to;
              return (
                <Link
                  key={to}
                  to={to}
                  className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-medium transition-colors ${
                    active ? 'text-[#1A73E8]' : 'text-[#5F6368] hover:text-[#202124]'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2 : 1.75} />
                  <span>{label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </>
  );
}

export default Navbar;
