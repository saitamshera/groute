import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Copy, Check, Link2, Maximize2, X } from 'lucide-react';
import { copyText } from '../../utils/formatters.js';

export function InviteShareCard({ inviteCode, groupName }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [largeQrDataUrl, setLargeQrDataUrl] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const inviteUrl = typeof window !== 'undefined' && inviteCode
    ? `${window.location.origin}/dashboard?join=${encodeURIComponent(inviteCode)}`
    : '';

  useEffect(() => {
    let cancelled = false;
    if (!inviteUrl) return;
    QRCode.toDataURL(inviteUrl, { width: 156, margin: 1, color: { dark: '#202124', light: '#ffffff' } })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [inviteUrl]);

  useEffect(() => {
    let cancelled = false;
    if (!isModalOpen || !inviteUrl) return;
    QRCode.toDataURL(inviteUrl, { width: 480, margin: 2, color: { dark: '#202124', light: '#ffffff' } })
      .then((url) => {
        if (!cancelled) setLargeQrDataUrl(url);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isModalOpen, inviteUrl]);

  useEffect(() => {
    if (!isModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isModalOpen]);

  if (!inviteCode) return null;

  const handleCopyCode = () => {
    copyText(inviteCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyLink = () => {
    if (!inviteUrl) return;
    copyText(inviteUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const modalSrc = largeQrDataUrl || qrDataUrl;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between p-3 rounded-2xl bg-[#f8f9fa] border border-[#dadce0]">
        <span className="font-mono text-xl sm:text-2xl font-black tracking-widest text-[#202124]">
          {inviteCode}
        </span>
        <button
          type="button"
          onClick={handleCopyCode}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1a73e8] hover:bg-[#1557d0] text-white text-xs font-bold shadow-xs transition-colors"
        >
          {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
        </button>
      </div>

      <div className="flex items-center gap-3 p-3 rounded-2xl bg-[#f8f9fa] border border-[#dadce0]">
        {qrDataUrl && (
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            aria-label="Enlarge QR code"
            title="Click to enlarge QR code"
            className="group relative w-20 h-20 rounded-xl border border-[#dadce0] bg-white p-1 shrink-0 cursor-pointer hover:ring-2 hover:ring-[#1A73E8]/30 hover:border-[#1A73E8]/50 transition focus:outline-none focus:ring-2 focus:ring-[#1A73E8]"
          >
            <img
              src={qrDataUrl}
              alt={`QR code to join group ${inviteCode}`}
              className="w-full h-full object-contain rounded-lg"
            />
            <span className="absolute bottom-1 right-1 w-5 h-5 rounded-md bg-white/95 border border-[#dadce0] text-[#5f6368] group-hover:text-[#1A73E8] group-hover:border-[#1A73E8]/40 shadow-xs flex items-center justify-center opacity-80 group-hover:opacity-100 transition">
              <Maximize2 className="w-3 h-3" strokeWidth={2} />
            </span>
          </button>
        )}
        <div className="min-w-0 flex-1 space-y-2 text-left">
          <p className="text-[11px] font-bold text-[#202124]">Scan QR or Share Invite Link</p>
          <p className="text-[10px] text-[#5f6368] truncate font-mono">{inviteUrl}</p>
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-[#e8f0fe] text-[#1a73e8] border border-[#dadce0] text-xs font-bold transition-colors"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#1e8e3e]" /> : <Link2 className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Link Copied' : 'Copy Invite Link'}</span>
          </button>
        </div>
      </div>

      {isModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={groupName ? `Invite QR code for ${groupName}` : 'Invite QR code'}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsModalOpen(false);
          }}
          className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm sm:max-w-md bg-white rounded-2xl border border-[#E8EAED] shadow-[0_8px_28px_rgba(60,64,67,0.28)] overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#E8EAED]">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-[#202124] truncate">
                  {groupName || 'Scan to Join Group'}
                </h3>
                {groupName && (
                  <p className="text-xs text-[#5F6368]">Scan QR code to join</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close QR code modal"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] transition-colors shrink-0"
              >
                <X className="w-5 h-5" strokeWidth={2} />
              </button>
            </div>

            <div className="p-6 flex flex-col items-center gap-5 bg-[#F8F9FA]/50">
              <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-[#E8EAED] shadow-xs">
                {modalSrc && (
                  <img
                    src={modalSrc}
                    alt={`High-resolution QR code to join group ${inviteCode}`}
                    className="w-64 h-64 sm:w-80 sm:h-80 object-contain block"
                  />
                )}
              </div>

              <div className="text-center space-y-1">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#5F6368] block">
                  Join Code
                </span>
                <p className="font-mono text-2xl sm:text-3xl font-bold tracking-[0.2em] text-[#202124]">
                  {inviteCode}
                </p>
              </div>

              <div className="flex items-center justify-center gap-2.5 w-full">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#1A73E8] hover:bg-[#1557B0] text-white text-xs font-medium transition-colors"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-[#E8F0FE] text-[#1A73E8] border border-[#DADCE0] text-xs font-medium transition-colors"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-[#188038]" /> : <Link2 className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Link Copied' : 'Copy Invite Link'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

export default InviteShareCard;
