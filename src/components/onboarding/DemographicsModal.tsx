'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, X } from 'lucide-react';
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
import { getCountryOptionsWithDetected } from '@/lib/countries';
import {
  GoogleMapsLocationPicker,
  type DetectedLocationPayload,
} from '@/components/maps/GoogleMapsLocationPicker';

export const OPEN_PREFERENCES_MODAL_EVENT = 'opinionnet:open-preferences';
export const DEMOGRAPHICS_UPDATED_EVENT = 'opinionnet:demographics-updated';

export function DemographicsModal() {
  const { user, isAuthenticated, isInitialized } = useAuth();
  const [isOpen, setIsOpen] = useState(false);

  const [ageGroup, setAgeGroup] = useState<AgeGroup>('prefer_not_to_say');
  const [gender, setGender] = useState<GenderOption>('prefer_not_to_say');
  const [countryCode, setCountryCode] = useState('');
  const [detectedCountryName, setDetectedCountryName] = useState('');
  const [region, setRegion] = useState('');
  const [analyticsConsent, setAnalyticsConsent] = useState(false);

  const loadCurrentDemographics = useCallback((uid: string) => {
    const demo = getMyDemographics(uid);
    setAgeGroup(demo.age_group);
    setGender(demo.gender);
    setCountryCode(demo.country_code);
    setDetectedCountryName('');
    setRegion(demo.region);
    setAnalyticsConsent(demo.analytics_consent);
    return demo;
  }, []);

  useEffect(() => {
    if (!isInitialized || !isAuthenticated || !user?.id) {
      setIsOpen(false);
      return;
    }

    const demo = loadCurrentDemographics(user.id);
    if (!demo.onboarding_completed) {
      const timer = window.setTimeout(() => setIsOpen(true), 450);
      return () => window.clearTimeout(timer);
    }
  }, [isInitialized, isAuthenticated, user?.id, loadCurrentDemographics]);

  // Allow opening the modal on demand from Profile -> Privacy & Data
  useEffect(() => {
    const handleOpenRequest = () => {
      if (!user?.id) return;
      loadCurrentDemographics(user.id);
      setIsOpen(true);
    };

    window.addEventListener(OPEN_PREFERENCES_MODAL_EVENT, handleOpenRequest);
    return () => {
      window.removeEventListener(OPEN_PREFERENCES_MODAL_EVENT, handleOpenRequest);
    };
  }, [user?.id, loadCurrentDemographics]);

  // Close cleanly on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const countryOptions = useMemo(
    () => getCountryOptionsWithDetected(countryCode, detectedCountryName),
    [countryCode, detectedCountryName]
  );

  const handleLocationDetected = useCallback((loc: DetectedLocationPayload) => {
    if (loc.countryCode) {
      setCountryCode(loc.countryCode.toUpperCase());
      setDetectedCountryName(loc.countryName);
    }
    if (loc.region) {
      setRegion(loc.region);
    }
  }, []);

  if (!isOpen || !user?.id) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveMyDemographics(user.id, {
      age_group: ageGroup,
      gender,
      country_code: countryCode,
      region: region.trim(),
      analytics_consent: analyticsConsent,
      onboarding_completed: true,
    });
    window.dispatchEvent(new CustomEvent(DEMOGRAPHICS_UPDATED_EVENT));
    setIsOpen(false);
  };

  const handleSkip = () => {
    const current = getMyDemographics(user.id);
    if (!current.onboarding_completed) {
      saveMyDemographics(user.id, {
        analytics_consent: current.analytics_consent,
        onboarding_completed: true,
      });
    }
    setIsOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-scrim backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="demographics-modal-title"
    >
      <div className="w-full sm:max-w-xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-line shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-5 border-b border-line shrink-0">
          <div className="space-y-1.5">
            <h2
              id="demographics-modal-title"
              className="font-display text-2xl font-bold text-ink tracking-tight leading-snug"
            >
              Personalize &amp; Privacy Preferences
            </h2>
            <p className="text-sm text-muted leading-relaxed">
              Optional profile details in three quick steps. Never shown on your public profile.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSkip}
            aria-label="Close preferences"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted hover:text-ink hover:bg-surface-2 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Ordered Form Body */}
        <form id="demographics-modal-form" onSubmit={handleSave} className="overflow-y-auto px-6 py-6 space-y-7">
          {/* 01. Age group */}
          <section className="space-y-3" aria-labelledby="step-age-heading">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2.5">
                <span className="font-display text-xs font-semibold text-accent tabular-nums">01</span>
                <h3 id="step-age-heading" className="text-sm font-semibold text-ink">
                  Age group
                </h3>
              </div>
              <span className="text-xs text-faint">Optional</span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" role="radiogroup" aria-labelledby="step-age-heading">
              {AGE_GROUP_OPTIONS.map((opt) => {
                const selected = ageGroup === opt.value;
                const isPreferNot = opt.value === 'prefer_not_to_say';
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setAgeGroup(opt.value)}
                    className={`h-10 px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                      isPreferNot ? 'col-span-3 sm:col-span-2' : ''
                    } ${
                      selected
                        ? 'border-accent bg-accent/15 text-ink font-semibold'
                        : 'border-line bg-surface-2/70 text-muted hover:text-ink hover:border-line-strong'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 02. Gender */}
          <section className="pt-6 border-t border-line space-y-3" aria-labelledby="step-gender-heading">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2.5">
                <span className="font-display text-xs font-semibold text-accent tabular-nums">02</span>
                <h3 id="step-gender-heading" className="text-sm font-semibold text-ink">
                  Gender
                </h3>
              </div>
              <span className="text-xs text-faint">Optional</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-labelledby="step-gender-heading">
              {GENDER_OPTIONS.map((opt) => {
                const selected = gender === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setGender(opt.value)}
                    className={`h-10 px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? 'border-accent bg-accent/15 text-ink font-semibold'
                        : 'border-line bg-surface-2/70 text-muted hover:text-ink hover:border-line-strong'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 03. Country & region (Google Maps) */}
          <section className="pt-6 border-t border-line space-y-4" aria-labelledby="step-country-heading">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2.5">
                <span className="font-display text-xs font-semibold text-accent tabular-nums">03</span>
                <h3 id="step-country-heading" className="text-sm font-semibold text-ink">
                  Country &amp; region
                </h3>
              </div>
              <span className="text-xs text-faint">Google Maps or manual</span>
            </div>

            <GoogleMapsLocationPicker
              countryCode={countryCode}
              region={region}
              onLocationDetected={handleLocationDetected}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1.5">
                <label htmlFor="onboard-country" className="block text-xs font-medium text-muted">
                  Country
                </label>
                <select
                  id="onboard-country"
                  value={countryCode}
                  onChange={(e) => {
                    setCountryCode(e.target.value);
                    setDetectedCountryName('');
                  }}
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-2 border border-line text-sm text-ink focus:outline-none focus:border-accent"
                >
                  {countryOptions.map((c) => (
                    <option key={c.value || 'none'} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="onboard-region" className="block text-xs font-medium text-muted">
                  Approximate region
                </label>
                <input
                  id="onboard-region"
                  type="text"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  maxLength={80}
                  placeholder="e.g. Île-de-France, California"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-2 border border-line text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <p className="flex items-center gap-1.5 text-xs text-faint">
              <Lock size={12} className="shrink-0" />
              <span>Only coarse country &amp; region are saved — exact coordinates are never stored.</span>
            </p>
          </section>

          {/* 04. Anonymized preference insights */}
          <section className="pt-6 border-t border-line" aria-labelledby="step-privacy-heading">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-display text-xs font-semibold text-accent tabular-nums">04</span>
                  <h3 id="step-privacy-heading" className="text-sm font-semibold text-ink">
                    Allow anonymized preference insights
                  </h3>
                </div>
                <p className="text-xs text-muted leading-relaxed pl-6">
                  Let your votes in research battles contribute to aggregated trend reports (shown
                  only in groups of 10+ people, never tied to your name). Change or delete anytime
                  in Profile &rarr; Privacy &amp; Data.
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={analyticsConsent}
                aria-labelledby="step-privacy-heading"
                onClick={() => setAnalyticsConsent((prev) => !prev)}
                className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  analyticsConsent
                    ? 'bg-accent-solid border-accent'
                    : 'bg-surface-2 border-line-strong'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                    analyticsConsent ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </section>
        </form>

        {/* Sticky Footer Actions */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 px-6 py-4 border-t border-line bg-surface shrink-0">
          <button
            type="button"
            onClick={handleSkip}
            className="w-full sm:w-auto h-11 px-5 rounded-xl border border-line bg-surface-2 hover:border-line-strong text-sm font-semibold text-muted hover:text-ink transition-colors whitespace-nowrap"
          >
            Skip for now
          </button>
          <button
            type="submit"
            form="demographics-modal-form"
            className="w-full sm:w-auto h-11 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-sm font-semibold transition-colors shadow-md whitespace-nowrap"
          >
            Save Preferences
          </button>
        </div>
      </div>
    </div>
  );
}

export default DemographicsModal;
