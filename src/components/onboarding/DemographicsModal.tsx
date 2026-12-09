"use client";

import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  getMyDemographics,
  saveMyDemographics,
} from '@/services/analyticsService';
import {
  AGE_GROUP_OPTIONS,
  GENDER_OPTIONS,
  type AgeGroup,
  type GenderOption,
} from '@/types/analytics';

const COMMON_COUNTRIES = [
  { value: '', label: 'Select country (optional)' },
  { value: 'US', label: 'United States' },
  { value: 'GB', label: 'United Kingdom' },
  { value: 'DE', label: 'Germany' },
  { value: 'FR', label: 'France' },
  { value: 'ES', label: 'Spain' },
  { value: 'IT', label: 'Italy' },
  { value: 'PL', label: 'Poland' },
  { value: 'UA', label: 'Ukraine' },
  { value: 'RU', label: 'Russia' },
  { value: 'KZ', label: 'Kazakhstan' },
  { value: 'CA', label: 'Canada' },
  { value: 'JP', label: 'Japan' },
  { value: 'KR', label: 'South Korea' },
  { value: 'BR', label: 'Brazil' },
  { value: 'AU', label: 'Australia' },
  { value: 'OTHER', label: 'Other' },
];

export function DemographicsModal() {
  const { user, isAuthenticated, isInitialized } = useAuth();
  const [isOpen, setIsOpen] = useState(false);

  const [ageGroup, setAgeGroup] = useState<AgeGroup>('prefer_not_to_say');
  const [gender, setGender] = useState<GenderOption>('prefer_not_to_say');
  const [countryCode, setCountryCode] = useState('');
  const [region, setRegion] = useState('');
  const [analyticsConsent, setAnalyticsConsent] = useState(false);

  useEffect(() => {
    if (!isInitialized || !isAuthenticated || !user?.id) {
      setIsOpen(false);
      return;
    }

    const demo = getMyDemographics(user.id);
    if (!demo.onboarding_completed) {
      setAgeGroup(demo.age_group);
      setGender(demo.gender);
      setCountryCode(demo.country_code);
      setRegion(demo.region);
      setAnalyticsConsent(demo.analytics_consent);
      // Slight delay so the page settles smoothly after Google Sign-In
      const timer = window.setTimeout(() => setIsOpen(true), 450);
      return () => window.clearTimeout(timer);
    }
  }, [isInitialized, isAuthenticated, user?.id]);

  if (!isOpen || !user?.id) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveMyDemographics(user.id, {
      age_group: ageGroup,
      gender,
      country_code: countryCode,
      region,
      analytics_consent: analyticsConsent,
      onboarding_completed: true,
    });
    setIsOpen(false);
  };

  const handleSkip = () => {
    saveMyDemographics(user.id, {
      analytics_consent: false,
      onboarding_completed: true,
    });
    setIsOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-scrim backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="demographics-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-surface border border-line shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-5 pb-4 border-b border-line">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-accent text-xs font-semibold uppercase tracking-wider">
              <ShieldCheck size={15} />
              <span>Optional Profile Setup</span>
            </div>
            <h2
              id="demographics-modal-title"
              className="font-display text-xl font-bold text-ink leading-tight"
            >
              Personalize &amp; Privacy Preferences
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              Share coarse demographics if you wish. Your exact details are never shown publicly.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSkip}
            aria-label="Skip profile setup"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted hover:text-ink hover:bg-surface-2 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} className="px-5 sm:px-6 py-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="onboard-age"
                className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
              >
                Age Group
              </label>
              <select
                id="onboard-age"
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value as AgeGroup)}
                className="w-full h-11 px-3.5 rounded-xl bg-surface-2 border border-line text-sm text-ink focus:outline-none focus:border-accent"
              >
                {AGE_GROUP_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="onboard-gender"
                className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
              >
                Gender
              </label>
              <select
                id="onboard-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as GenderOption)}
                className="w-full h-11 px-3.5 rounded-xl bg-surface-2 border border-line text-sm text-ink focus:outline-none focus:border-accent"
              >
                {GENDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="onboard-country"
                className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
              >
                Country
              </label>
              <select
                id="onboard-country"
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-surface-2 border border-line text-sm text-ink focus:outline-none focus:border-accent"
              >
                {COMMON_COUNTRIES.map((c) => (
                  <option key={c.value || 'none'} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="onboard-region"
                className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
              >
                Approx. Region
              </label>
              <input
                id="onboard-region"
                type="text"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                maxLength={80}
                placeholder="e.g. Western Europe, California"
                className="w-full h-11 px-3.5 rounded-xl bg-surface-2 border border-line text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* Explicit Opt-In Analytics Consent */}
          <div className="rounded-xl bg-surface-2 border border-line p-4 space-y-2">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div className="space-y-1">
                <span className="text-sm font-semibold text-ink block">
                  Allow anonymized preference insights
                </span>
                <span className="text-xs text-muted block leading-relaxed">
                  Let your votes in research battles contribute to aggregated trend reports (shown
                  only in groups of 10+ people, never tied to your name). You can change or delete
                  this anytime in Profile &rarr; Privacy &amp; Data.
                </span>
              </div>
              <input
                type="checkbox"
                checked={analyticsConsent}
                onChange={(e) => setAnalyticsConsent(e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0 accent-[#c9a87c] rounded cursor-pointer"
              />
            </label>
          </div>

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleSkip}
              className="w-full sm:w-auto h-11 px-5 rounded-xl border border-line bg-surface-2 text-sm font-semibold text-muted hover:text-ink transition-colors"
            >
              Skip for now
            </button>
            <button
              type="submit"
              className="w-full sm:w-auto h-11 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-sm font-semibold transition-colors shadow-md"
            >
              Save Preferences
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default DemographicsModal;
