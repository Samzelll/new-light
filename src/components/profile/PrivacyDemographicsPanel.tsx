'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Trash2, Check, Sparkles, Lock, SlidersHorizontal } from 'lucide-react';
import {
  getMyDemographics,
  getMyPreferenceSignals,
  revokeAndDeleteMyAnalyticsData,
  saveMyDemographics,
  syncDemographicsFromServer,
} from '@/services/analyticsService';
import {
  AGE_GROUP_OPTIONS,
  ANALYTICS_DOMAIN_LABELS,
  GENDER_OPTIONS,
  type AgeGroup,
  type GenderOption,
  type UserPreferenceSignal,
} from '@/types/analytics';
import { formatDate } from '@/utils/formatters';
import { getCountryOptionsWithDetected } from '@/lib/countries';
import {
  GoogleMapsLocationPicker,
  type DetectedLocationPayload,
} from '@/components/maps/GoogleMapsLocationPicker';
import {
  DEMOGRAPHICS_UPDATED_EVENT,
  OPEN_PREFERENCES_MODAL_EVENT,
} from '@/components/onboarding/DemographicsModal';

export interface PrivacyDemographicsPanelProps {
  userId: string;
}

export function PrivacyDemographicsPanel({ userId }: PrivacyDemographicsPanelProps) {
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('prefer_not_to_say');
  const [gender, setGender] = useState<GenderOption>('prefer_not_to_say');
  const [countryCode, setCountryCode] = useState('');
  const [detectedCountryName, setDetectedCountryName] = useState('');
  const [region, setRegion] = useState('');
  const [analyticsConsent, setAnalyticsConsent] = useState(false);
  const [consentedAt, setConsentedAt] = useState<string | null>(null);
  const [signals, setSignals] = useState<UserPreferenceSignal[]>([]);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletedNotice, setDeletedNotice] = useState(false);

  const hydrateLocal = useCallback((uid: string) => {
    const demo = getMyDemographics(uid);
    setAgeGroup(demo.age_group);
    setGender(demo.gender);
    setCountryCode(demo.country_code);
    setDetectedCountryName('');
    setRegion(demo.region);
    setAnalyticsConsent(demo.analytics_consent);
    setConsentedAt(demo.consented_at);
    setSignals(getMyPreferenceSignals(uid));
  }, []);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    hydrateLocal(userId);

    syncDemographicsFromServer(userId)
      .then((res) => {
        if (!active) return;
        setAgeGroup(res.demographics.age_group);
        setGender(res.demographics.gender);
        setCountryCode(res.demographics.country_code);
        setRegion(res.demographics.region);
        setAnalyticsConsent(res.demographics.analytics_consent);
        setConsentedAt(res.demographics.consented_at);
        setSignals(res.signals);
      })
      .catch(() => {});

    const handleUpdated = () => hydrateLocal(userId);
    window.addEventListener(DEMOGRAPHICS_UPDATED_EVENT, handleUpdated);

    return () => {
      active = false;
      window.removeEventListener(DEMOGRAPHICS_UPDATED_EVENT, handleUpdated);
    };
  }, [userId, hydrateLocal]);

  const countryOptions = useMemo(
    () => getCountryOptionsWithDetected(countryCode, detectedCountryName, 'Not specified'),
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

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = saveMyDemographics(userId, {
      age_group: ageGroup,
      gender,
      country_code: countryCode,
      region: region.trim(),
      analytics_consent: analyticsConsent,
      onboarding_completed: true,
    });
    setConsentedAt(updated.consented_at);
    setSignals(getMyPreferenceSignals(userId));
    setDeletedNotice(false);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2600);
  };

  const handleDeleteAll = () => {
    const cleared = revokeAndDeleteMyAnalyticsData(userId);
    setAgeGroup(cleared.age_group);
    setGender(cleared.gender);
    setCountryCode(cleared.country_code);
    setDetectedCountryName('');
    setRegion(cleared.region);
    setAnalyticsConsent(false);
    setConsentedAt(null);
    setSignals([]);
    setConfirmDelete(false);
    setDeletedNotice(true);
    window.setTimeout(() => setDeletedNotice(false), 3200);
  };

  return (
    <div className="space-y-6">
      {/* Demographics & Consent Form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl bg-surface border border-line p-5 sm:p-6 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-5 border-b border-line">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
              <ShieldCheck size={18} className="text-accent" />
              <span>Demographics &amp; Analytics Consent</span>
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              Stored privately for your account only. Never displayed on your public profile.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {consentedAt && analyticsConsent ? (
              <span className="text-xs font-medium text-accent-soft">
                Opted in · {formatDate(consentedAt)}
              </span>
            ) : (
              <span className="text-xs text-muted">Analytics off</span>
            )}
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent(OPEN_PREFERENCES_MODAL_EVENT))}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-line bg-surface-2 hover:border-line-strong text-xs font-medium text-muted hover:text-ink transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal size={13} className="text-accent" />
              <span>Quick setup</span>
            </button>
          </div>
        </div>

        {/* 01. Age group */}
        <section className="space-y-3" aria-labelledby="priv-age-heading">
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-xs font-semibold text-accent tabular-nums">01</span>
            <h3 id="priv-age-heading" className="text-sm font-semibold text-ink">
              Age group
            </h3>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" role="radiogroup" aria-labelledby="priv-age-heading">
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
        <section className="pt-5 border-t border-line space-y-3" aria-labelledby="priv-gender-heading">
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-xs font-semibold text-accent tabular-nums">02</span>
            <h3 id="priv-gender-heading" className="text-sm font-semibold text-ink">
              Gender
            </h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-labelledby="priv-gender-heading">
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

        {/* 03. Country & region */}
        <section className="pt-5 border-t border-line space-y-4" aria-labelledby="priv-country-heading">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2.5">
              <span className="font-display text-xs font-semibold text-accent tabular-nums">03</span>
              <h3 id="priv-country-heading" className="text-sm font-semibold text-ink">
                Country &amp; region
              </h3>
            </div>
            <span className="text-xs text-faint">Google Maps or manual</span>
          </div>

          <GoogleMapsLocationPicker
            countryCode={countryCode}
            region={region}
            onLocationDetected={handleLocationDetected}
            compact
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1.5">
              <label htmlFor="priv-country" className="block text-xs font-medium text-muted">
                Country
              </label>
              <select
                id="priv-country"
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
              <label htmlFor="priv-region" className="block text-xs font-medium text-muted">
                Approximate region
              </label>
              <input
                id="priv-region"
                type="text"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                maxLength={80}
                placeholder="e.g. Western Europe, Texas"
                className="w-full h-11 px-3.5 rounded-xl bg-surface-2 border border-line text-sm text-ink placeholder:text-faint focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          <p className="flex items-center gap-1.5 text-xs text-faint">
            <Lock size={12} className="shrink-0" />
            <span>Only coarse country &amp; region are stored — exact coordinates are never saved.</span>
          </p>
        </section>

        {/* 04. Explicit Consent Switch */}
        <section className="pt-5 border-t border-line" aria-labelledby="priv-consent-heading">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-baseline gap-2.5">
                <span className="font-display text-xs font-semibold text-accent tabular-nums">04</span>
                <h3 id="priv-consent-heading" className="text-sm font-semibold text-ink">
                  Participate in anonymized preference research
                </h3>
              </div>
              <p className="text-xs text-muted leading-relaxed pl-6">
                When enabled, votes on research-classified battles help form k-anonymous cohort
                insights (minimum 10 respondents per group). Turning this off immediately removes
                your stored preference signals.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={analyticsConsent}
              aria-labelledby="priv-consent-heading"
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-line">
          <div className="text-xs font-medium min-h-[18px]">
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-accent-soft">
                <Check size={14} /> Privacy settings saved.
              </span>
            )}
            {deletedNotice && (
              <span className="inline-flex items-center gap-1.5 text-muted">
                All demographic and preference data deleted.
              </span>
            )}
          </div>

          <button
            type="submit"
            className="h-11 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-sm font-semibold transition-colors shadow-sm whitespace-nowrap"
          >
            Save Privacy Settings
          </button>
        </div>
      </form>

      {/* Transparent My Preference Signals List */}
      <div className="rounded-2xl bg-surface border border-line p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-ink flex items-center gap-2">
            <Sparkles size={16} className="text-accent" />
            <span>Your Preference Signals ({signals.length})</span>
          </h3>
          <span className="text-xs text-muted">Visible only to you</span>
        </div>

        {!analyticsConsent ? (
          <div className="rounded-xl bg-surface-2 border border-line p-4 flex items-center gap-3 text-xs text-muted">
            <Lock size={16} className="shrink-0 text-faint" />
            <span>
              Preference analytics are currently off. Your votes are never stored as preference
              signals.
            </span>
          </div>
        ) : signals.length === 0 ? (
          <p className="text-xs text-muted leading-relaxed">
            No preference signals recorded yet. When you vote on research-classified battles, your
            recorded choices will appear here transparently.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {signals.map((sig) => (
              <div
                key={sig.id}
                className="rounded-xl bg-surface-2 border border-line p-3.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                  <span className="font-semibold text-accent-soft">
                    {ANALYTICS_DOMAIN_LABELS[sig.domain] || sig.domain}
                  </span>
                  <span>{formatDate(sig.recorded_at)}</span>
                </div>
                <p className="text-sm font-semibold text-ink truncate">{sig.contest_title}</p>
                <p className="text-xs text-muted">
                  Preference: <span className="text-ink font-medium">{sig.chosen_trait.replace(/_/g, ' ')}</span>
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Revoke & Delete Data Action */}
      <div className="rounded-2xl bg-surface border border-line p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-ink">Delete Demographic &amp; Preference Data</h3>
          <p className="text-xs text-muted leading-relaxed">
            Revokes analytics consent and permanently wipes your demographics and recorded taste
            signals. Your account and votes remain intact.
          </p>
        </div>

        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="h-11 px-4 rounded-xl border border-red-500/40 text-red-400 hover:bg-red-500/10 text-xs font-semibold flex items-center justify-center gap-2 shrink-0 transition-colors whitespace-nowrap"
          >
            <Trash2 size={14} />
            <span>Revoke &amp; Delete</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="h-10 px-3.5 rounded-xl bg-surface-2 border border-line text-xs font-semibold text-muted hover:text-ink whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteAll}
              className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold whitespace-nowrap"
            >
              Confirm Delete
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default PrivacyDemographicsPanel;
