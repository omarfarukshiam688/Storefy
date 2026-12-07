'use client';

import type { StorefrontThemeId } from '@/lib/storefront/themes';
import { STOREFRONT_THEMES } from '@/lib/storefront/themes';
import { formatCurrency } from '@/lib/currency';

export function ThemePreview({ themeId }: { themeId: StorefrontThemeId }) {
  const theme = STOREFRONT_THEMES.find((t) => t.id === themeId)!;
  const { accent, surface, mood } = theme;

  // Common styles
  const isDark = mood === 'tech' || mood === 'sport' || mood === 'editorial';
  const textColor = isDark ? '#ffffff' : '#1e1e1e';
  const mutedColor = isDark ? '#a0a0a0' : '#6b6b6b';
  const cardBg = isDark ? '#1a1a2e' : '#ffffff';
  const borderColor = isDark ? '#333' : '#e5e5e5';
  const headerBg = isDark ? '#0d0d1a' : '#fafafa';

  // Theme-specific hero images as SVG
  const heroImages: Record<StorefrontThemeId, string> = {
    'sugar-studio': `
      <svg viewBox="0 0 400 220" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg-sugar" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style="stop-color:#fff5ec"/>
            <stop offset="100%" style="stop-color:#fae4d7"/>
          </linearGradient>
        </defs>
        <rect fill="url(#bg-sugar)" width="400" height="220"/>
        <ellipse cx="320" cy="60" rx="80" ry="50" fill="#efc5ae" opacity="0.6"/>
        <ellipse cx="350" cy="160" rx="60" ry="40" fill="#a94f39" opacity="0.15"/>
        <g transform="translate(80, 80)">
          <ellipse cx="0" cy="0" rx="35" ry="25" fill="#fae4d7" stroke="#a94f39" stroke-width="1"/>
          <ellipse cx="0" cy="-20" rx="25" ry="18" fill="#fef3e8" stroke="#a94f39" stroke-width="1"/>
          <ellipse cx="-8" cy="-28" rx="8" ry="6" fill="#e8b4a0"/>
          <ellipse cx="8" cy="-28" rx="8" ry="6" fill="#e8b4a0"/>
          <path d="M-10 10 Q0 0 10 10" stroke="#a94f39" stroke-width="2" fill="none"/>
        </g>
        <g transform="translate(280, 120)">
          <rect x="-15" y="-8" width="30" height="16" rx="3" fill="#fef3e8" stroke="#a94f39" stroke-width="0.5"/>
          <rect x="-12" y="-5" width="24" height="10" rx="2" fill="#a94f39" opacity="0.2"/>
        </g>
        <g transform="translate(320, 100)">
          <ellipse cx="0" cy="0" rx="12" ry="10" fill="#fae4d7" stroke="#a94f39" stroke-width="0.5"/>
          <ellipse cx="0" cy="-8" rx="8" ry="7" fill="#fef3e8" stroke="#a94f39" stroke-width="0.5"/>
        </g>
      </svg>
    `,
    'hearth-table': `
      <svg viewBox="0 0 400 220" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg-hearth" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" style="stop-color:#263a2a"/>
            <stop offset="100%" style="stop-color:#1a2a1a"/>
          </linearGradient>
        </defs>
        <rect fill="url(#bg-hearth)" width="400" height="220"/>
        <ellipse cx="100" cy="180" rx="120" ry="60" fill="#d9ae76" opacity="0.08"/>
        <g transform="translate(120, 90)">
          <ellipse cx="0" cy="0" rx="45" ry="28" fill="#2d4a2d" stroke="#486344" stroke-width="1.5"/>
          <ellipse cx="0" cy="-25" rx="30" ry="20" fill="#3a5a3a"/>
          <ellipse cx="-10" cy="-30" rx="6" ry="4" fill="#486344" opacity="0.4"/>
          <ellipse cx="10" cy="-30" rx="6" ry="4" fill="#486344" opacity="0.4"/>
        </g>
        <g transform="translate(120, 145)">
          <rect x="-30" y="0" width="60" height="8" rx="2" fill="#486344" opacity="0.3"/>
          <rect x="-25" y="12" width="50" height="4" rx="1" fill="#486344" opacity="0.2"/>
        </g>
        <g transform="translate(280, 110)">
          <rect x="-20" y="-10" width="40" height="50" rx="3" fill="#d7d0ac" stroke="#486344" stroke-width="0.5"/>
          <ellipse cx="0" cy="-35" rx="15" ry="10" fill="#e8e0c8"/>
          <ellipse cx="0" cy="-35" rx="8" ry="5" fill="#d9ae76" opacity="0.5"/>
        </g>
        <g transform="translate(330, 150)">
          <ellipse cx="0" cy="0" rx="15" ry="10" fill="#3a5a3a" stroke="#486344" stroke-width="0.5"/>
          <rect x="-8" y="5" width="16" height="8" rx="2" fill="#d9ae76" opacity="0.4"/>
        </g>
      </svg>
    `,
    'mode-atelier': `
      <svg viewBox="0 0 400 220" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg-mode" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style="stop-color:#f1efec"/>
            <stop offset="100%" style="stop-color:#e8e6e2"/>
          </linearGradient>
        </defs>
        <rect fill="url(#bg-mode)" width="400" height="220"/>
        <rect x="0" y="0" width="200" height="220" fill="#000" opacity="0.02"/>
        <g transform="translate(80, 60)">
          <rect x="-35" y="-40" width="70" height="100" fill="#fff" stroke="#000" stroke-width="0.5"/>
          <rect x="-30" y="-35" width="60" height="80" fill="#fafafa"/>
          <ellipse cx="0" cy="-45" rx="20" ry="15" fill="#e8e6e2"/>
          <rect x="-15" y="-15" width="30" height="25" rx="2" fill="#ddd" stroke="#ccc" stroke-width="0.5"/>
        </g>
        <g transform="translate(100, 170)">
          <rect x="-15" y="0" width="30" height="6" rx="1" fill="#000" opacity="0.15"/>
          <rect x="-10" y="10" width="20" height="3" rx="1" fill="#000" opacity="0.08"/>
        </g>
        <g transform="translate(280, 50)">
          <rect x="-40" y="-60" width="80" height="140" fill="#1a1a1a" stroke="#000" stroke-width="0.5"/>
          <rect x="-35" y="-55" width="70" height="120" fill="#2a2a2a"/>
          <ellipse cx="0" cy="-65" rx="25" ry="18" fill="#333"/>
          <rect x="-20" y="-20" width="40" height="30" rx="2" fill="#444" stroke="#555" stroke-width="0.5"/>
          <rect x="-15" y="15" width="30" height="4" rx="1" fill="#666"/>
        </g>
        <g transform="translate(280, 195)">
          <rect x="-20" y="0" width="40" height="4" rx="1" fill="#fff" opacity="0.15"/>
          <rect x="-15" y="8" width="30" height="2" rx="1" fill="#fff" opacity="0.08"/>
        </g>
      </svg>
    `,
    'glow-house': `
      <svg viewBox="0 0 400 220" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg-glow" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" style="stop-color:#fbf0f3"/>
            <stop offset="100%" style="stop-color:#f5e6ec"/>
          </linearGradient>
          <radialGradient id="glow-orb" cx="50%" cy="50%" r="50%">
            <stop offset="0%" style="stop-color:#a65e73;stop-opacity:0.3"/>
            <stop offset="100%" style="stop-color:#a65e73;stop-opacity:0"/>
          </radialGradient>
        </defs>
        <rect fill="url(#bg-glow)" width="400" height="220"/>
        <ellipse cx="200" cy="110" rx="150" ry="100" fill="url(#glow-orb)"/>
        <g transform="translate(200, 110)">
          <ellipse cx="0" cy="0" rx="70" ry="50" fill="#fff" stroke="#a65e73" stroke-width="0.5" opacity="0.8"/>
          <ellipse cx="0" cy="-15" rx="45" ry="30" fill="#fbf0f3" stroke="#a65e73" stroke-width="0.5"/>
          <ellipse cx="0" cy="-50" rx="25" ry="18" fill="#f8e8ee" stroke="#a65e73" stroke-width="0.5"/>
          <ellipse cx="0" cy="-50" rx="12" ry="8" fill="#a65e73" opacity="0.2"/>
          <ellipse cx="-8" cy="-58" rx="5" ry="4" fill="#a65e73" opacity="0.4"/>
          <ellipse cx="8" cy="-58" rx="5" ry="4" fill="#a65e73" opacity="0.4"/>
        </g>
        <g transform="translate(100, 170)">
          <rect x="-20" y="0" width="40" height="6" rx="2" fill="#a65e73" opacity="0.2"/>
          <rect x="-15" y="10" width="30" height="3" rx="1" fill="#a65e73" opacity="0.12"/>
        </g>
        <g transform="translate(300, 170)">
          <rect x="-20" y="0" width="40" height="6" rx="2" fill="#a65e73" opacity="0.2"/>
          <rect x="-15" y="10" width="30" height="3" rx="1" fill="#a65e73" opacity="0.12"/>
        </g>
      </svg>
    `,
    'circuit-lab': `
      <svg viewBox="0 0 400 220" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg-circuit" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" style="stop-color:#0d1423"/>
            <stop offset="100%" style="stop-color:#101725"/>
          </linearGradient>
          <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#2563eb" stroke-width="0.3" opacity="0.15"/>
          </pattern>
        </defs>
        <rect fill="url(#bg-circuit)" width="400" height="220"/>
        <rect fill="url(#grid)" width="400" height="220"/>
        <g transform="translate(80, 70)">
          <rect x="-50" y="-40" width="100" height="80" rx="8" fill="#16253d" stroke="#2563eb" stroke-width="1" opacity="0.8"/>
          <rect x="-45" y="-35" width="90" height="70" rx="6" fill="#0d1423"/>
          <rect x="-30" y="-20" width="60" height="12" rx="3" fill="#2563eb" opacity="0.3"/>
          <rect x="-25" y="-5" width="50" height="8" rx="2" fill="#2563eb" opacity="0.2"/>
          <rect x="-20" y="10" width="40" height="6" rx="2" fill="#2563eb" opacity="0.15"/>
          <circle cx="35" cy="-30" r="8" fill="#2563eb" opacity="0.4"/>
          <rect x="25" y="-35" width="12" height="12" rx="2" fill="#2563eb" opacity="0.3"/>
        </g>
        <g transform="translate(280, 80)">
          <rect x="-40" y="-50" width="80" height="100" rx="8" fill="#0d1423" stroke="#2563eb" stroke-width="1" opacity="0.6"/>
          <rect x="-35" y="-45" width="70" height="90" rx="6" fill="#16253d"/>
          <rect x="-25" y="-30" width="50" height="8" rx="2" fill="#2563eb" opacity="0.25"/>
          <rect x="-20" y="-15" width="40" height="6" rx="2" fill="#2563eb" opacity="0.18"/>
          <rect x="-15" y="0" width="30" height="5" rx="1" fill="#2563eb" opacity="0.12"/>
          <rect x="-10" y="10" width="20" height="4" rx="1" fill="#2563eb" opacity="0.1"/>
          <circle cx="30" cy="-40" r="10" fill="#2563eb" opacity="0.3"/>
        </g>
        <g transform="translate(200, 190)">
          <rect x="-60" y="0" width="120" height="4" rx="2" fill="#2563eb" opacity="0.2"/>
          <rect x="-40" y="8" width="80" height="2" rx="1" fill="#2563eb" opacity="0.12"/>
        </g>
      </svg>
    `,
    'form-and-field': `
      <svg viewBox="0 0 400 220" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg-form" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" style="stop-color:#f2f0e8"/>
            <stop offset="100%" style="stop-color:#ebe8dd"/>
          </linearGradient>
        </defs>
        <rect fill="url(#bg-form)" width="400" height="220"/>
        <ellipse cx="100" cy="180" rx="80" ry="40" fill="#6d654f" opacity="0.05"/>
        <ellipse cx="300" cy="200" rx="100" ry="50" fill="#6d654f" opacity="0.03"/>
        <g transform="translate(100, 80)">
          <ellipse cx="0" cy="0" rx="40" ry="25" fill="#ddd8c9" stroke="#6d654f" stroke-width="0.5"/>
          <ellipse cx="0" cy="-22" rx="25" ry="16" fill="#f2f0e8" stroke="#6d654f" stroke-width="0.5"/>
          <ellipse cx="0" cy="-40" rx="15" ry="10" fill="#ebe8dd" stroke="#6d654f" stroke-width="0.5"/>
          <path d="M-5 -45 Q0 -55 5 -45" stroke="#6d654f" stroke-width="1.5" fill="none"/>
        </g>
        <g transform="translate(100, 145)">
          <rect x="-25" y="0" width="50" height="6" rx="2" fill="#6d654f" opacity="0.15"/>
          <rect x="-20" y="10" width="40" height="3" rx="1" fill="#6d654f" opacity="0.1"/>
        </g>
        <g transform="translate(280, 70)">
          <rect x="-35" y="-35" width="70" height="80" rx="8" fill="#fff" stroke="#e0dcc8" stroke-width="1"/>
          <rect x="-30" y="-30" width="60" height="70" rx="6" fill="#f7f4ed"/>
          <ellipse cx="0" cy="-38" rx="20" ry="14" fill="#f0ebe0" stroke="#d0c8b0" stroke-width="0.5"/>
          <rect x="-18" y="-10" width="36" height="28" rx="3" fill="#ebe8dd" stroke="#d8d0b8" stroke-width="0.5"/>
          <rect x="-12" y="22" width="24" height="6" rx="2" fill="#e8e0d0"/>
        </g>
        <g transform="translate(280, 155)">
          <rect x="-20" y="0" width="40" height="6" rx="2" fill="#6d654f" opacity="0.15"/>
          <rect x="-15" y="10" width="30" height="3" rx="1" fill="#6d654f" opacity="0.1"/>
        </g>
        <g transform="translate(330, 120)">
          <ellipse cx="0" cy="0" rx="15" ry="10" fill="#fff" stroke="#d8d0b8" stroke-width="0.5"/>
          <ellipse cx="0" cy="-8" rx="10" ry="7" fill="#f2f0e8" stroke="#d8d0b8" stroke-width="0.5"/>
        </g>
      </svg>
    `,
    'paper-trail': `
      <svg viewBox="0 0 400 220" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg-paper" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" style="stop-color:#f7f0dd"/>
            <stop offset="100%" style="stop-color:#efe7d0"/>
          </linearGradient>
          <pattern id="paper-lines" width="100" height="24" patternUnits="userSpaceOnUse">
            <line x1="0" y1="20" x2="100" y2="20" stroke="#cbbd9a" stroke-width="0.5" opacity="0.4"/>
          </pattern>
        </defs>
        <rect fill="url(#bg-paper)" width="400" height="220"/>
        <rect fill="url(#paper-lines)" width="400" height="220" opacity="0.3"/>
        <g transform="translate(80, 70)">
          <rect x="-50" y="-60" width="100" height="140" rx="2" fill="#fff" stroke="#cbbd9a" stroke-width="1"/>
          <rect x="-45" y="-55" width="90" height="130" fill="#fefbf0"/>
          <line x1="-35" y1="-40" x2="35" y2="-40" stroke="#8b452f" stroke-width="1.5" opacity="0.8"/>
          <line x1="-35" y1="-20" x2="20" y2="-20" stroke="#8b452f" stroke-width="0.8" opacity="0.6"/>
          <line x1="-35" y1="0" x2="30" y2="0" stroke="#8b452f" stroke-width="0.6" opacity="0.4"/>
          <line x1="-35" y1="20" x2="15" y2="20" stroke="#8b452f" stroke-width="0.5" opacity="0.3"/>
          <line x1="-35" y1="40" x2="25" y2="40" stroke="#8b452f" stroke-width="0.5" opacity="0.3"/>
          <line x1="-35" y1="60" x2="10" y2="60" stroke="#8b452f" stroke-width="0.5" opacity="0.3"/>
        </g>
        <g transform="translate(280, 60)">
          <g transform="rotate(-3)">
            <rect x="-45" y="-50" width="90" height="120" rx="2" fill="#e8dcbf" stroke="#cbbd9a" stroke-width="1"/>
            <rect x="-40" y="-45" width="80" height="110" fill="#f5ede0"/>
            <line x1="-30" y1="-35" x2="30" y2="-35" stroke="#8b452f" stroke-width="1.5" opacity="0.8"/>
            <line x1="-30" y1="-10" x2="20" y2="-10" stroke="#8b452f" stroke-width="0.8" opacity="0.6"/>
            <line x1="-30" y1="15" x2="25" y2="15" stroke="#8b452f" stroke-width="0.6" opacity="0.4"/>
            <line x1="-30" y1="40" x2="15" y2="40" stroke="#8b452f" stroke-width="0.5" opacity="0.3"/>
          </g>
        </g>
        <g transform="translate(200, 185)">
          <rect x="-50" y="0" width="100" height="4" rx="2" fill="#8b452f" opacity="0.15"/>
          <rect x="-40" y="8" width="80" height="2" rx="1" fill="#8b452f" opacity="0.1"/>
        </g>
      </svg>
    `,
    'motion-club': `
      <svg viewBox="0 0 400 220" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bg-motion" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style="stop-color:#c83f25"/>
            <stop offset="100%" style="stop-color:#a0301d"/>
          </linearGradient>
          <pattern id="motion-lines" width="400" height="20" patternUnits="userSpaceOnUse">
            <line x1="0" y1="0" x2="400" y2="0" stroke="#fff" stroke-width="1" opacity="0.05"/>
          </pattern>
        </defs>
        <rect fill="url(#bg-motion)" width="400" height="220"/>
        <rect fill="url(#motion-lines)" width="400" height="220"/>
        <g transform="translate(80, 70)" transform="rotate(-2)">
          <rect x="-50" y="-40" width="100" height="90" rx="4" fill="#f4f1ed" stroke="#fff" stroke-width="1" opacity="0.2"/>
          <rect x="-45" y="-35" width="90" height="80" fill="#faf8f5" opacity="0.9"/>
          <rect x="-30" y="-20" width="60" height="10" rx="2" fill="#fff" opacity="0.3"/>
          <rect x="-25" y="-5" width="50" height="7" rx="2" fill="#fff" opacity="0.2"/>
          <rect x="-20" y="12" width="40" height="5" rx="1" fill="#fff" opacity="0.15"/>
          <circle cx="35" cy="-30" r="10" fill="#fff" opacity="0.2"/>
        </g>
        <g transform="translate(280, 90)" transform="rotate(3)">
          <rect x="-40" y="-50" width="80" height="120" rx="4" fill="#f4f1ed" stroke="#fff" stroke-width="1" opacity="0.2"/>
          <rect x="-35" y="-45" width="70" height="110" fill="#faf8f5" opacity="0.9"/>
          <rect x="-25" y="-30" width="50" height="10" rx="2" fill="#fff" opacity="0.3"/>
          <rect x="-20" y="-15" width="40" height="7" rx="2" fill="#fff" opacity="0.2"/>
          <rect x="-15" y="2" width="30" height="6" rx="1" fill="#fff" opacity="0.15"/>
          <rect x="-10" y="14" width="20" height="4" rx="1" fill="#fff" opacity="0.1"/>
          <circle cx="30" cy="-40" r="12" fill="#fff" opacity="0.15"/>
        </g>
        <g transform="translate(200, 190)">
          <rect x="-70" y="0" width="140" height="5" rx="2" fill="#fff" opacity="0.15"/>
          <rect x="-50" y="10" width="100" height="3" rx="1" fill="#fff" opacity="0.1"/>
        </g>
      </svg>
    `,
  };

  const heroSvg = heroImages[themeId] || heroImages['sugar-studio'];

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      style={{
        backgroundColor: surface,
        color: textColor,
      }}
    >
      {/* Header/Navigation bar */}
      <div
        className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between px-4 py-2"
        style={{
          backgroundColor: headerBg,
          borderBottom: `1px solid ${borderColor}`,
        }}
      >
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded" style={{ backgroundColor: accent }} />
          <span className="text-xs font-semibold" style={{ color: textColor }}>Storefy</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs" style={{ color: mutedColor }}>Products</span>
          <span className="text-xs" style={{ color: mutedColor }}>Categories</span>
          <span className="text-xs" style={{ color: mutedColor }}>About</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full" style={{ backgroundColor: isDark ? '#333' : '#e5e5e5' }} />
          <div className="w-5 h-5 rounded-full" style={{ backgroundColor: accent }} />
        </div>
      </div>

      {/* Hero Section */}
      <div className="absolute inset-0 flex flex-col pt-12 pb-4 px-4">
        <div className="flex-1 flex flex-col items-center justify-center">
          {/* Hero SVG - the main storefront visual */}
          <div
            className="w-full max-w-[380px] mx-auto"
            style={{
              maxHeight: '160px',
            }}
            dangerouslySetInnerHTML={{ __html: heroSvg }}
          />
        </div>
        {/* Product cards row */}
        <div
          className="flex gap-2 mt-auto mb-2 px-2"
          style={{ overflowX: 'auto', paddingBottom: '4px' }}
        >
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="flex-shrink-0"
              style={{
                width: '90px',
                backgroundColor: cardBg,
                border: `1px solid ${borderColor}`,
                borderRadius: mood === 'editorial' ? '0' : mood === 'sport' ? '0' : '8px',
              }}
            >
              <div
                className="aspect-square relative overflow-hidden"
                style={{
                  backgroundColor: isDark ? '#222' : '#f5f5f5',
                  borderBottom: `1px solid ${borderColor}`,
                }}
              >
                <div className="absolute inset-0 flex items-center justify-center" style={{ color: accent }}>
                  {i === 1 && '📦'}
                  {i === 2 && '🛍️'}
                  {i === 3 && '🎁'}
                </div>
              </div>
              <div className="p-2">
                <div
                  className="text-xs font-medium truncate"
                  style={{ color: textColor, height: '18px' }}
                >
                  Product {i}
                </div>
                <div
                  className="text-xs mt-0.5"
                  style={{ color: accent, fontWeight: 600 }}
                >
                  {formatCurrency(2900)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}