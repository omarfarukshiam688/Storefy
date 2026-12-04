'use client';

import * as React from 'react';
import { DISTRICTS } from '@/lib/delivery/locations';
import { cn } from '@/lib/utils';

interface DistrictSelectProps {
  value: string;
  onChange: (key: string) => void;
  disabled?: boolean;
  error?: string;
}

export function DistrictSelect({ value, onChange, disabled, error }: DistrictSelectProps) {
  const [search, setSearch] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const selected = DISTRICTS.find((d) => d.key === value);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return DISTRICTS;
    return DISTRICTS.filter(
      (d) =>
        d.label.toLowerCase().includes(q) ||
        d.aliases.some((a) => a.toLowerCase().includes(q))
    );
  }, [search]);

  React.useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleSelect = (key: string) => {
    onChange(key);
    setOpen(false);
    setSearch('');
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex h-11 w-full items-center justify-between rounded-lg border border-input bg-background px-4 text-base shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent disabled:cursor-not-allowed disabled:opacity-50',
          error && 'border-destructive'
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className={cn(!selected && 'text-muted-foreground')}>
          {selected ? selected.label : 'Select your district'}
        </span>
        <svg className="h-4 w-4 opacity-50" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-lg border border-border bg-white shadow-lg">
          <div className="p-2">
            <input
              type="text"
              placeholder="Search districts..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <ul
            role="listbox"
            className="max-h-60 overflow-y-auto p-1"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-sm text-muted-foreground">No districts found</li>
            ) : (
              filtered.map((d) => (
                <li
                  key={d.key}
                  role="option"
                  aria-selected={value === d.key}
                  onClick={() => handleSelect(d.key)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelect(d.key);
                    }
                  }}
                  tabIndex={0}
                  className={cn(
                    'cursor-pointer rounded-md px-3 py-2 text-sm transition-colors hover:bg-accent',
                    value === d.key && 'bg-violet-50 text-violet-700 font-medium'
                  )}
                >
                  {d.label}
                </li>
              ))
            )}
          </ul>
        </div>
      )}
      {error && <p className="mt-1 text-sm font-medium text-destructive">{error}</p>}
    </div>
  );
}
