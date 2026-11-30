import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Check, Link2 } from 'lucide-react';

export function InviteShareCard({ inviteCode }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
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

  if (!inviteCode) return null;

  const handleCopyCode = () => {
    navigator.clipboard.writeText(inviteCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyLink = () => {
    if (!inviteUrl) return;
    navigator.clipboard.writeText(inviteUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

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
          <img
            src={qrDataUrl}
            alt={`QR code to join group ${inviteCode}`}
            className="w-20 h-20 rounded-xl border border-[#dadce0] bg-white p-1 shrink-0"
          />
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
    </div>
  );
}

export default InviteShareCard;
