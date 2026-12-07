import React from 'react';
import { getAvatar } from '../utils/avatars';

export function AvatarBadge({ avatarId, size = 'md', status }) {
  const av = getAvatar(avatarId);
  const sizes = {
    sm: 'w-8 h-8 text-base',
    md: 'w-10 h-10 text-xl',
    lg: 'w-14 h-14 text-3xl',
    xl: 'w-20 h-20 text-4xl',
  };

  return (
    <div className="relative inline-flex shrink-0">
      <div
        className={`${sizes[size] || sizes.md} rounded-xl bg-gradient-to-br ${av.gradient} flex items-center justify-center shadow-lg border border-white/15 select-none`}
        title={av.label}
      >
        <span>{av.glyph}</span>
      </div>
      {status && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#0a0f1e] ${
            status === 'active' || status === 'connected'
              ? 'bg-emerald-400'
              : status === 'disconnected'
              ? 'bg-amber-400'
              : 'bg-rose-500'
          }`}
        />
      )}
    </div>
  );
}
