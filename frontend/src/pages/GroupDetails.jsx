import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Plus, Trash2, ArrowLeft, Users, QrCode, ChevronDown, ChevronUp } from 'lucide-react';
import api from '../services/api.js';
import useAuthStore from '../store/authStore.js';
import { timeAgo } from '../utils/formatters.js';
import InviteShareCard from '../components/common/InviteShareCard.jsx';
import MonogramAvatar from '../components/common/MonogramAvatar.jsx';

export function GroupDetails() {
  const { groupId } = useParams();
  const currentUser = useAuthStore((s) => s.user);

  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [trips, setTrips] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [showMobileQr, setShowMobileQr] = useState(false);

  const loadGroup = async () => {
    setIsLoading(true);
    try {
      const data = await api.getGroupDetails(groupId);
      setGroup(data.group);
      setMembers(data.members || []);
      setTrips(data.trips || []);
    } catch (err) {
      setError(err.message || 'Failed to load group');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadGroup();
  }, [groupId]);

  const handleRemoveMember = async (userId) => {
    if (!window.confirm('Are you sure you want to remove this member from the group?')) return;
    try {
      await api.removeMember(groupId, userId);
      loadGroup();
    } catch (err) {
      alert(err.message || 'Failed to remove member');
    }
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5 animate-pulse">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-[#E8EAED]" />
          <div className="h-6 w-52 rounded bg-[#E8EAED]" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-5">
            <div className="h-28 rounded-2xl bg-[#F1F3F4]" />
            <div className="h-64 rounded-2xl bg-[#F1F3F4]" />
          </div>
          <div className="lg:col-span-5 h-72 rounded-2xl bg-[#F1F3F4]" />
        </div>
      </div>
    );
  }

  if (error || !group) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center">
        <div className="bg-white border border-[#E8EAED] p-6 rounded-2xl space-y-4">
          <p className="text-[#D93025] text-sm font-medium">{error || 'Group not found'}</p>
          <Link to="/dashboard" className="inline-block px-4 py-2 rounded-full bg-[#1A73E8] text-white text-xs font-medium">
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/dashboard"
            className="w-9 h-9 rounded-full bg-white hover:bg-[#F1F3F4] text-[#5F6368] border border-[#E8EAED] flex items-center justify-center transition-colors shrink-0"
            aria-label="Back to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
          </Link>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#202124] truncate">
              {group.name}
            </h1>
            <p className="text-xs text-[#5F6368] tabular-nums">
              {members.length} member{members.length === 1 ? '' : 's'} · {trips.length} trip{trips.length === 1 ? '' : 's'} · Created {timeAgo(group.created_at)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMobileQr(!showMobileQr)}
            className="lg:hidden inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-white border border-[#E8EAED] text-[#202124] text-xs font-medium"
          >
            <QrCode className="w-3.5 h-3.5 text-[#1A73E8]" strokeWidth={1.75} />
            <span>Invite QR</span>
            {showMobileQr ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <Link
            to={`/trips/new?group=${group.id}`}
            className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-xs transition-colors"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            <span>Plan Trip</span>
          </Link>
        </div>
      </div>

      {/* Mobile Collapsible QR Share Card */}
      {showMobileQr && (
        <div className="lg:hidden bg-white p-4 rounded-2xl border border-[#E8EAED]">
          <InviteShareCard inviteCode={group.invite_code} groupName={group.name} />
        </div>
      )}

      {/* 12-Column Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column (7 cols): Members + Group Trips */}
        <div className="lg:col-span-7 space-y-5">
          {/* Flat Hairline-Divided Members Card */}
          <div className="bg-white rounded-2xl border border-[#E8EAED] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E8EAED] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#1A73E8]" strokeWidth={1.75} />
                <h2 className="text-xs font-medium uppercase tracking-wider text-[#5F6368]">
                  Members ({members.length})
                </h2>
              </div>
              <span className="text-xs text-[#5F6368]">
                {group.isOwner ? 'Group Owner' : 'Member'}
              </span>
            </div>

            <div className="divide-y divide-[#E8EAED]">
              {members.map((mem) => (
                <div
                  key={mem.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F8F9FA] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MonogramAvatar name={mem.name} size="md" />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-semibold text-[#202124] truncate">{mem.name}</p>
                      <p className="text-xs text-[#5F6368] truncate">{mem.email}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                        mem.role === 'OWNER'
                          ? 'bg-[#FEF7E0] text-[#E37400]'
                          : 'bg-[#F1F3F4] text-[#5F6368]'
                      }`}
                    >
                      {mem.role === 'OWNER' ? 'Owner' : 'Member'}
                    </span>

                    {group.isOwner && mem.id !== currentUser?.id && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(mem.id)}
                        title="Remove Member"
                        aria-label={`Remove ${mem.name}`}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[#5F6368] hover:text-[#D93025] hover:bg-[#FCE8E6] transition-colors"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Group Trips Grid */}
          <div className="space-y-3">
            <h2 className="text-xs font-medium uppercase tracking-wider text-[#5F6368] px-1">
              Group Trips ({trips.length})
            </h2>

            {trips.length === 0 ? (
              <div className="bg-white rounded-2xl p-6 text-center text-[#5F6368] text-xs border border-[#E8EAED]">
                No trips planned for this group yet.{' '}
                <Link to={`/trips/new?group=${group.id}`} className="text-[#1A73E8] font-medium hover:underline">
                  Plan one now
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {trips.map((trip) => {
                  const isActive = trip.status === 'ACTIVE';
                  return (
                    <div
                      key={trip.id}
                      className={`bg-white p-4 rounded-2xl border flex flex-col justify-between gap-4 ${
                        isActive ? 'border-[#1A73E8]' : 'border-[#E8EAED]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                              isActive
                                ? 'bg-[#E6F4EA] text-[#188038]'
                                : 'bg-[#F1F3F4] text-[#5F6368]'
                            }`}
                          >
                            {trip.status}
                          </span>
                          {trip.distance && (
                            <span className="text-xs text-[#5F6368] tabular-nums">{trip.distance}</span>
                          )}
                        </div>

                        <h4 className="font-display text-sm font-semibold text-[#202124] truncate">{trip.name}</h4>
                        <p className="text-xs text-[#5F6368] truncate mt-1">
                          {trip.origin} → {trip.destination}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-[#E8EAED] flex items-center justify-between">
                        <span className="text-[11px] text-[#5F6368] tabular-nums">
                          {trip.estimated_duration || 'Duration N/A'}
                        </span>

                        <Link
                          to={`/trips/${trip.id}`}
                          className="px-3.5 py-1.5 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-xs transition-colors"
                        >
                          {isActive ? 'Open Live Map' : 'View Trip'}
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (5 cols): Sticky Invite QR & Share Card */}
        <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-[#E8EAED] space-y-3">
            <div>
              <span className="text-xs font-medium uppercase tracking-wider text-[#1A73E8] block">
                Invite Travelers
              </span>
              <p className="text-xs text-[#5F6368] mt-1">
                Share this join code, invite link, or QR code so friends can join immediately on their phones.
              </p>
            </div>
            <InviteShareCard inviteCode={group.invite_code} groupName={group.name} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default GroupDetails;
