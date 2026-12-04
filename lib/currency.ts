// BDT-only currency formatter for Storefy Bangladesh
// Storefy is exclusively a Bangladesh-focused SaaS platform.
// All tenants operate in Bangladesh using BDT (Bangladeshi Taka, ৳).

const BDT_SYMBOL = '৳';
const BDT_NAME = 'Bangladeshi Taka';

const BDT_FORMATTER = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function getCurrencySymbol(_currency?: string): string {
  return BDT_SYMBOL;
}

export function getCurrencyName(): string {
  return BDT_NAME;
}

export function formatCurrency(amount: number, options?: {
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
} | string): string {
  // Accept optional second arg as either options object or legacy currency string (ignored)
  const minDigits = typeof options === 'object' && options !== null
    ? (options as { minimumFractionDigits?: number }).minimumFractionDigits ?? 2
    : 2;

  // Use thousands separators for readability, always BDT symbol
  if (minDigits === 2) {
    return `${BDT_SYMBOL}${BDT_FORMATTER.format(amount)}`;
  }
  // Custom decimal places: format manually
  return `${BDT_SYMBOL}${amount.toFixed(minDigits)}`;
}

export function parseCurrency(amount: string): number {
  const cleanAmount = amount.replace(BDT_SYMBOL, '').replace(/[,\s]/g, '');
  return parseFloat(cleanAmount) || 0;
}