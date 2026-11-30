import React, { useState, useEffect } from 'react';
import { X, UserPlus, ArrowRight, Check } from 'lucide-react';
import api from '../services/api.js';

export function JoinGroupModal({ isOpen, onClose, onGroupJoined, initialCode = '' }) {
  const [inviteCode, setInviteCode] = useState(initialCode);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (initialCode) {
      setInviteCode(initialCode.toUpperCase());
    }
  }, [initialCode]);

  if (!isOpen) return null;

  const handleJoin = async (e) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setIsLoading(true);
    setError('');
    setSuccessMessage('');

    try {
      const data = await api.joinGroup({ invite_code: inviteCode.trim().toUpperCase() });
      setSuccessMessage(data.message || 'Joined group successfully!');
      if (onGroupJoined) onGroupJoined(data.group);
      setTimeout(() => {
        handleClose();
      }, 1200);
    } catch (err) {
      setError(err.message || 'Invalid invite code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleClose = () => {
    setInviteCode('');
    setError('');
    setSuccessMessage('');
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

        <div className="flex items-center gap-3 mb-5 pr-8">
          <div className="w-10 h-10 rounded-full bg-[#E6F4EA] flex items-center justify-center text-[#188038] shrink-0">
            <UserPlus className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <h3 className="font-display text-base sm:text-lg font-semibold text-[#202124]">Join Travel Group</h3>
            <p className="text-xs text-[#5F6368]">Enter the invite code shared by your group</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-[#FCE8E6] text-[#D93025] text-xs font-medium">
            {error}
          </div>
        )}

        {successMessage && (
          <div className="mb-4 p-3 rounded-xl bg-[#E6F4EA] text-[#188038] text-xs font-medium flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" strokeWidth={2} />
            <span>{successMessage}</span>
          </div>
        )}

        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#5F6368] mb-1.5">Invite Code</label>
            <input
              type="text"
              required
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              placeholder="e.g. MANALI26"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8EAED] text-[#202124] placeholder-[#80868B] text-base sm:text-sm font-mono tracking-wider uppercase focus:outline-none focus:border-[#1A73E8]"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading || !inviteCode.trim()}
            className="w-full min-h-[44px] py-2.5 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 touch-manipulation"
          >
            <span>{isLoading ? 'Joining…' : 'Join Group'}</span>
            <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </form>
      </div>
    </div>
  );
}

export default JoinGroupModal;
