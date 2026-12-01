import React, { useState } from 'react';
import { X, Users, Check, ArrowRight } from 'lucide-react';
import api from '../services/api.js';
import InviteShareCard from '../components/common/InviteShareCard.jsx';

export function CreateGroupModal({ isOpen, onClose, onGroupCreated }) {
  const [name, setName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [createdGroup, setCreatedGroup] = useState(null);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsLoading(true);
    setError('');

    try {
      const data = await api.createGroup({ name: name.trim() });
      setCreatedGroup(data.group);
      if (onGroupCreated) onGroupCreated(data.group);
    } catch (err) {
      setError(err.message || 'Failed to create group.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleClose = () => {
    setName('');
    setCreatedGroup(null);
    setError('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/30 backdrop-blur-[2px]">
      <div className="relative w-full sm:max-w-md bg-white border border-[#E8EAED] rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-6 shadow-gmap max-h-[90dvh] overflow-y-auto">
        <div className="w-8 h-1 bg-[#DADCE0] rounded-full mx-auto mb-3 sm:hidden" />

        <button
          type="button"
          onClick={handleClose}
          aria-label="Close"
          className="absolute top-3.5 right-3.5 w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] transition-colors touch-manipulation"
        >
          <X className="w-5 h-5" strokeWidth={1.75} />
        </button>

        {!createdGroup ? (
          <div>
            <div className="flex items-center gap-3 mb-5 pr-8">
              <div className="w-10 h-10 rounded-full bg-[#E8F0FE] flex items-center justify-center text-[#1A73E8] shrink-0">
                <Users className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <div>
                <h3 className="font-display text-base sm:text-lg font-semibold text-[#202124]">Create Travel Group</h3>
                <p className="text-xs text-[#5F6368]">Plan and track trips with your friends</p>
              </div>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-[#FCE8E6] text-[#D93025] text-xs font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#5F6368] mb-1.5">Group Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Manali Road Trip, Ladakh Riders"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8EAED] text-[#202124] placeholder-[#80868B] text-base sm:text-sm focus:outline-none focus:border-[#1A73E8]"
                />
              </div>

              <button
                type="submit"
                disabled={isLoading || !name.trim()}
                className="w-full min-h-[44px] py-2.5 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 touch-manipulation"
              >
                <span>{isLoading ? 'Creating Group…' : 'Create Group'}</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </form>
          </div>
        ) : (
          <div className="text-center py-1">
            <div className="w-12 h-12 rounded-full bg-[#E6F4EA] text-[#188038] flex items-center justify-center mx-auto mb-3">
              <Check className="w-6 h-6" strokeWidth={2} />
            </div>

            <h3 className="font-display text-lg font-semibold text-[#202124] mb-1">Group Created</h3>
            <p className="text-xs text-[#5F6368] mb-5">
              Share this invite code or QR with friends to join <span className="text-[#202124] font-medium">{createdGroup.name}</span>.
            </p>

            <div className="mb-5">
              <InviteShareCard inviteCode={createdGroup.invite_code} groupName={createdGroup.name} />
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="w-full min-h-[44px] py-2.5 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-sm transition-colors touch-manipulation"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default CreateGroupModal;
