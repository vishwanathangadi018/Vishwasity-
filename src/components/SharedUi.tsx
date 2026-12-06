import React, { useState } from 'react';
import { BookOpen, AlertTriangle, X } from 'lucide-react';
import type { SiteSettings } from '../types/vishwasity';

export function VishwasityMark({
  logoUrl,
  size = 28,
}: {
  logoUrl?: string | null;
  size?: number;
}) {
  const [imgError, setImgError] = useState(false);

  if (logoUrl && !imgError) {
    return (
      <img
        src={logoUrl}
        alt="Brand logo"
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        style={{ width: size, height: size }}
        className="rounded-lg object-cover shrink-0"
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="vshGlassA" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--brand-primary, #2563eb)" />
          <stop offset="100%" stopColor="var(--brand-secondary, #4f46e5)" />
        </linearGradient>
        <linearGradient id="vshGlassB" x1="32" y1="6" x2="8" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--brand-accent, #0ea5e9)" stopOpacity="0.9" />
          <stop offset="100%" stopColor="var(--brand-primary, #2563eb)" stopOpacity="0.65" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="32" height="32" rx="10" fill="url(#vshGlassA)" fillOpacity="0.14" stroke="url(#vshGlassA)" strokeWidth="1.5" />
      <path d="M9.5 11.5L18 26.5L26.5 11.5" stroke="url(#vshGlassA)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 11.5L18 19L22 11.5" stroke="url(#vshGlassB)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-blue-500/10 via-indigo-500/10 to-sky-500/10 dark:from-blue-500/20 dark:to-indigo-900/30 text-slate-600 dark:text-slate-300 p-4 ${className}`}
      >
        <BookOpen className="w-7 h-7 mb-2 opacity-70" />
        {fallbackTitle && <span className="text-xs font-medium text-center line-clamp-2">{fallbackTitle}</span>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function getCardSurfaceClass(settings?: SiteSettings | null): string {
  const mode = settings?.card_appearance || 'liquid_glass';
  if (mode === 'solid_clean') return 'surface-solid';
  if (mode === 'bordered') return 'surface-bordered';
  return 'glass-surface';
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`p-2.5 rounded-xl ${
                destructive
                  ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                  : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 id="confirm-dialog-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{description}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-medium rounded-xl text-white whitespace-nowrap ${
              destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
