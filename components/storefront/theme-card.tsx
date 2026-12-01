'use client';

import type { StorefrontThemeId } from '@/lib/storefront/themes';
import { STOREFRONT_THEMES } from '@/lib/storefront/themes';
import { Check, Eye } from 'lucide-react';
import Image from 'next/image';

const THEME_PREVIEW_IMAGES: Record<StorefrontThemeId, string> = {
  'sugar-studio': '/storefront/themes/sugar-studio.png',
  'hearth-table': '/storefront/themes/hearth-and-table.png',
  'mode-atelier': '/storefront/themes/mode-atelier.png',
  'glow-house': '/storefront/themes/glow-atelier.png',
  'circuit-lab': '/storefront/themes/pixel-district.png',
  'form-and-field': '/storefront/themes/haven-and-hearth.png',
  'paper-trail': '/storefront/themes/paper-trail.png',
  'motion-club': '/storefront/themes/motion-club.png',
};

export function ThemeCard({
  themeId,
  selected,
  onSelect,
  onPreview,
  onUse,
  disabled,
}: {
  themeId: StorefrontThemeId;
  selected: boolean;
  onSelect: () => void;
  onPreview: () => void;
  onUse: () => void;
  disabled?: boolean;
}) {
  const theme = STOREFRONT_THEMES.find((item) => item.id === themeId);

if (!theme) {
  return null;
}

  const baseClasses = `group h-full overflow-hidden rounded-2xl border bg-white text-left shadow-sm transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 cursor-pointer ${
    selected ? 'border-violet-600 ring-2 ring-violet-600/20 shadow-md' : 'border-slate-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md'
  }`;

  const disabledClasses = `opacity-50 cursor-not-allowed pointer-events-none`;

  return (
    <div
      onClick={disabled ? undefined : onSelect}
      role="button"
      tabIndex={disabled ? -1 : 0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}
      aria-pressed={selected}
      className={`group ${disabled ? disabledClasses : ''} ${baseClasses}`}>
      <div
        className="relative aspect-[1.85] overflow-hidden bg-slate-100"
        aria-hidden="true"
      >
        <Image
          src={THEME_PREVIEW_IMAGES[themeId]}
          alt=""
          fill
          sizes="(min-width: 1280px) 32vw, (min-width: 640px) 48vw, 100vw"
          className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent opacity-100 transition-opacity duration-200 lg:opacity-0 lg:group-hover:opacity-100" />
        <div className="absolute inset-x-3 bottom-3 flex translate-y-0 gap-2 opacity-100 transition-all duration-200 lg:translate-y-2 lg:opacity-0 lg:group-hover:translate-y-0 lg:group-hover:opacity-100">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onPreview(); }}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-white/40 bg-black/35 px-3 py-2 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            aria-label={`Preview ${theme.name ?? 'theme'}`}
          >
            <Eye className="h-4 w-4" />
            Preview
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onUse(); }}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
            aria-label={`Use ${theme.name ?? 'theme'}`}
          >
            Use this theme
          </button>
        </div>
        {selected && (
          <span className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-violet-700 text-white shadow-md">
            <Check className="h-4 w-4" />
          </span>
        )}
      </div>
      <div className="flex min-h-36 flex-col gap-1.5 bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-950">{theme.name ?? 'theme'}</h3>
          <span className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white shadow-sm" style={{ backgroundColor: theme.accent }} />
        </div>
        <p className="text-xs font-medium text-slate-500">{theme.category ?? 'Uncategorized'}</p>
        <p className="text-sm leading-5 text-slate-600">{theme.description}</p>
      </div>
    </div>
  );
}
