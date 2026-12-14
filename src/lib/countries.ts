export interface CountryOption {
  value: string;
  label: string;
}

export const COUNTRIES: CountryOption[] = [
  { value: '', label: 'Select country (optional)' },
  { value: 'AU', label: 'Australia' },
  { value: 'AT', label: 'Austria' },
  { value: 'BE', label: 'Belgium' },
  { value: 'BR', label: 'Brazil' },
  { value: 'CA', label: 'Canada' },
  { value: 'CZ', label: 'Czechia' },
  { value: 'DK', label: 'Denmark' },
  { value: 'FI', label: 'Finland' },
  { value: 'FR', label: 'France' },
  { value: 'GE', label: 'Georgia' },
  { value: 'DE', label: 'Germany' },
  { value: 'GR', label: 'Greece' },
  { value: 'IN', label: 'India' },
  { value: 'IE', label: 'Ireland' },
  { value: 'IL', label: 'Israel' },
  { value: 'IT', label: 'Italy' },
  { value: 'JP', label: 'Japan' },
  { value: 'KZ', label: 'Kazakhstan' },
  { value: 'MX', label: 'Mexico' },
  { value: 'NL', label: 'Netherlands' },
  { value: 'NZ', label: 'New Zealand' },
  { value: 'NO', label: 'Norway' },
  { value: 'PL', label: 'Poland' },
  { value: 'PT', label: 'Portugal' },
  { value: 'RU', label: 'Russia' },
  { value: 'SG', label: 'Singapore' },
  { value: 'KR', label: 'South Korea' },
  { value: 'ES', label: 'Spain' },
  { value: 'SE', label: 'Sweden' },
  { value: 'CH', label: 'Switzerland' },
  { value: 'TR', label: 'Turkey' },
  { value: 'UA', label: 'Ukraine' },
  { value: 'AE', label: 'United Arab Emirates' },
  { value: 'GB', label: 'United Kingdom' },
  { value: 'US', label: 'United States' },
  { value: 'OTHER', label: 'Other' },
];

/**
 * Ensures any ISO-2 country code returned by Google Maps Geocoding is present
 * in the dropdown options, dynamically resolving its English display name when needed.
 */
export function getCountryOptionsWithDetected(
  currentCode: string,
  detectedName?: string,
  emptyLabel = 'Select country (optional)'
): CountryOption[] {
  const base = COUNTRIES.map((c, idx) => (idx === 0 ? { ...c, label: emptyLabel } : c));
  const code = currentCode.trim().toUpperCase();
  if (!code) return base;
  if (base.some((c) => c.value === code)) return base;

  let resolvedLabel = detectedName?.trim() || '';
  if (!resolvedLabel && typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
    try {
      const displayNames = new Intl.DisplayNames(['en'], { type: 'region' });
      resolvedLabel = displayNames.of(code) || code;
    } catch {
      resolvedLabel = code;
    }
  }

  return [
    base[0],
    { value: code, label: resolvedLabel || code },
    ...base.slice(1),
  ];
}
