'use client';

import type { StorefrontThemeId } from '@/lib/storefront/themes';
import { STOREFRONT_THEMES } from '@/lib/storefront/themes';
import { Check, Eye } from 'lucide-react';
import { ThemePreview } from './theme-preview';

export function ThemeCard({
  themeId,
  selected,
  onSelect,
  onPreview,
  onUse,
}: {
  themeId: StorefrontThemeId;
  selected: boolean;
  onSelect: () => void;
  onPreview: () => void;
  onUse: () => void;
}) {
  const theme = STOREFRONT_THEMES.find((item) => item.id === themeId)!;

  return (
    <div
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}
      aria-pressed={selected}
      className={`group overflow-hidden rounded-2xl border text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 cursor-pointer ${
        selected ? 'border-violet-600 ring-2 ring-violet-600/20' : 'border-slate-200 hover:border-slate-400'
      }`}
    >
      <div
        className="relative h-64 overflow-hidden"
        aria-hidden="true"
      >
        <ThemePreview themeId={themeId} />
        {/* Gradient overlay - hidden by default on mobile, shown on hover on desktop */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity duration-200" />
        {/* Buttons - always visible on mobile, hover-only on desktop */}
        <div className="absolute bottom-3 left-3 right-3 flex gap-2 opacity-100 translate-y-0 lg:opacity-0 lg:translate-y-2 lg:group-hover:opacity-100 lg:group-hover:translate-y-0 transition-opacity duration-200">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onPreview(); }}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-white bg-white/10 backdrop-blur-sm rounded-lg hover:bg-white/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            aria-label={`Preview ${theme.name}`}
          >
            <Eye className="h-4 w-4" />
            Preview
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onUse(); }}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-white bg-violet-600 hover:bg-violet-700 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
            aria-label={`Use ${theme.name}`}
          >
            Use this theme
          </button>
        </div>
        {selected && (
          <span className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-violet-700 text-white">
            <Check className="h-4 w-4" />
          </span>
        )}
      </div>
      <div className="space-y-1.5 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-950">{theme.name}</h3>
          <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: theme.accent }} />
        </div>
        <p className="text-xs font-medium text-slate-500">{theme.category}</p>
        <p className="text-sm leading-5 text-slate-600">{theme.description}</p>
      </div>
    </div>
  );
}
