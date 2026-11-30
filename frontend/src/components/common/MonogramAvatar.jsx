import React from 'react';

const AVATAR_PALETTES = [
  { bg: '#E8F0FE', text: '#1967D2' },
  { bg: '#E6F4EA', text: '#137333' },
  { bg: '#FEF7E0', text: '#B06000' },
  { bg: '#F3E8FD', text: '#7627BB' },
  { bg: '#FCE8E6', text: '#C5221F' }
];

export function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function getAvatarPalette(name = '') {
  const str = String(name || 'T');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
}

export function MonogramAvatar({ name = '', size = 'md', className = '' }) {
  const initials = getInitials(name);
  const palette = getAvatarPalette(name);
  const sizeClasses = {
    xs: 'w-6 h-6 text-[10px]',
    sm: 'w-8 h-8 text-xs',
    md: 'w-9 h-9 text-xs',
    lg: 'w-10 h-10 text-sm'
  };

  return (
    <div
      aria-label={name || 'Traveler'}
      style={{ backgroundColor: palette.bg, color: palette.text }}
      className={`rounded-full font-display font-semibold flex items-center justify-center shrink-0 select-none ${sizeClasses[size] || sizeClasses.md} ${className}`}
    >
      {initials}
    </div>
  );
}

export default MonogramAvatar;
