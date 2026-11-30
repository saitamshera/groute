import React, { useState } from 'react';
import { Shield, Eye, Lock, MapPin, User, Check, Smartphone } from 'lucide-react';
import useAuthStore from '../store/authStore.js';
import MonogramAvatar from '../components/common/MonogramAvatar.jsx';

const SECTIONS = [
  { id: 'profile', label: 'Profile', Icon: User },
  { id: 'tracking', label: 'Tracking & GPS', Icon: Smartphone },
  { id: 'routing', label: 'Map & Routing', Icon: MapPin },
  { id: 'privacy', label: 'Privacy & Security', Icon: Shield }
];

export function Settings() {
  const user = useAuthStore((s) => s.user);
  const updateProfile = useAuthStore((s) => s.updateProfile);

  const [name, setName] = useState(user?.name || '');
  const [activeSection, setActiveSection] = useState('profile');
  const [isSaved, setIsSaved] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await updateProfile({ name: name.trim() });
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 2500);
    } catch (err) {
      alert('Failed to update profile');
    }
  };

  return (
    <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#202124]">Settings</h1>
        <p className="text-xs text-[#5F6368] mt-0.5">Manage your profile, GPS behavior, and privacy controls</p>
      </div>

      {/* Mobile Horizontal Section Pills */}
      <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1">
        {SECTIONS.map(({ id, label, Icon }) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSection(id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                active ? 'bg-[#E8F0FE] text-[#1A73E8]' : 'bg-white border border-[#E8EAED] text-[#5F6368]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Google Account-Style 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
        {/* Left Sticky Nav Rail */}
        <aside className="hidden lg:block sticky top-20 bg-white rounded-2xl border border-[#E8EAED] p-2 space-y-0.5">
          {SECTIONS.map(({ id, label, Icon }) => {
            const active = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveSection(id)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-colors text-left ${
                  active
                    ? 'bg-[#E8F0FE] text-[#1A73E8]'
                    : 'text-[#5F6368] hover:bg-[#F8F9FA] hover:text-[#202124]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{label}</span>
              </button>
            );
          })}
        </aside>

        {/* Right Content Panels */}
        <div className="space-y-5">
          {/* Profile Panel */}
          <section className={`bg-white p-5 sm:p-6 rounded-2xl border border-[#E8EAED] space-y-4 ${activeSection !== 'profile' ? 'hidden lg:block' : ''}`}>
            <div className="flex items-center gap-3.5 pb-4 border-b border-[#E8EAED]">
              <MonogramAvatar name={name || user?.name || 'User'} size="lg" />
              <div>
                <h2 className="font-display text-base font-semibold text-[#202124]">Profile Information</h2>
                <p className="text-xs text-[#5F6368]">{user?.email}</p>
              </div>
            </div>

            <form onSubmit={handleSave} className="space-y-4 max-w-md">
              <div>
                <label className="block text-xs font-medium text-[#5F6368] mb-1.5">Display Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8EAED] text-[#202124] text-base sm:text-sm focus:outline-none focus:border-[#1A73E8]"
                />
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-xs transition-colors"
                >
                  Save Changes
                </button>
                {isSaved && (
                  <span className="text-xs text-[#188038] flex items-center gap-1 font-medium">
                    <Check className="w-4 h-4" strokeWidth={2} /> Saved
                  </span>
                )}
              </div>
            </form>
          </section>

          {/* Tracking & GPS Panel */}
          <section className={`bg-white p-5 sm:p-6 rounded-2xl border border-[#E8EAED] space-y-4 ${activeSection !== 'tracking' ? 'hidden lg:block' : ''}`}>
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-4 h-4 text-[#1A73E8]" strokeWidth={1.75} />
              <h2 className="font-display text-base font-semibold text-[#202124]">Tracking & Battery Guard</h2>
            </div>
            <div className="divide-y divide-[#E8EAED] text-xs">
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-[#202124]">Adaptive GPS Broadcast Interval</p>
                  <p className="text-[#5F6368] mt-0.5">Throttled to 3.5 seconds while moving to preserve mobile battery.</p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#E6F4EA] text-[#188038] font-medium shrink-0">Active</span>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-[#202124]">Offline Location Queue</p>
                  <p className="text-[#5F6368] mt-0.5">Buffers GPS pings locally during network drops and syncs automatically on reconnect.</p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#E8F0FE] text-[#1A73E8] font-medium shrink-0">Enabled</span>
              </div>
            </div>
          </section>

          {/* Map & Routing Panel */}
          <section className={`bg-white p-5 sm:p-6 rounded-2xl border border-[#E8EAED] space-y-3 ${activeSection !== 'routing' ? 'hidden lg:block' : ''}`}>
            <div className="flex items-center gap-2.5">
              <MapPin className="w-4 h-4 text-[#1A73E8]" strokeWidth={1.75} />
              <h2 className="font-display text-base font-semibold text-[#202124]">Map & Routing Stack</h2>
            </div>
            <p className="text-xs text-[#5F6368] leading-relaxed">
              GroupRoute renders interactive convoy maps with <strong>Leaflet</strong> + OpenStreetMap tiles and computes road polylines via <strong>OSRM</strong> (or <strong>Geoapify</strong> when configured on the backend).
            </p>
          </section>

          {/* Privacy & Security Panel */}
          <section className={`bg-white p-5 sm:p-6 rounded-2xl border border-[#E8EAED] space-y-4 ${activeSection !== 'privacy' ? 'hidden lg:block' : ''}`}>
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-[#1A73E8]" strokeWidth={1.75} />
              <h2 className="font-display text-base font-semibold text-[#202124]">Privacy & Security Guarantees</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#F8F9FA] p-4 rounded-xl border border-[#E8EAED] space-y-1">
                <div className="flex items-center gap-1.5 text-[#188038] text-xs font-medium">
                  <Eye className="w-4 h-4" strokeWidth={1.75} />
                  <span>Trip-Only Visibility</span>
                </div>
                <p className="text-xs text-[#5F6368] leading-relaxed">
                  Coordinates are broadcast only to members of your active trip room.
                </p>
              </div>
              <div className="bg-[#F8F9FA] p-4 rounded-xl border border-[#E8EAED] space-y-1">
                <div className="flex items-center gap-1.5 text-[#1A73E8] text-xs font-medium">
                  <Lock className="w-4 h-4" strokeWidth={1.75} />
                  <span>Automatic Termination</span>
                </div>
                <p className="text-xs text-[#5F6368] leading-relaxed">
                  Ending a trip or pausing sharing immediately halts GPS broadcasting.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default Settings;
