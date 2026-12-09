"use client";

import React, { useEffect, useState } from 'react';
import { ShieldCheck, Trash2, Check, Sparkles, Lock } from 'lucide-react';
import {
  getMyDemographics,
  getMyPreferenceSignals,
  revokeAndDeleteMyAnalyticsData,
  saveMyDemographics,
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

const COUNTRY_OPTIONS = [
  { value: '', label: 'Not specified' },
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

export interface PrivacyDemographicsPanelProps {
  userId: string;
}

export function PrivacyDemographicsPanel({ userId }: PrivacyDemographicsPanelProps) {
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('prefer_not_to_say');
  const [gender, setGender] = useState<GenderOption>('prefer_not_to_say');
  const [countryCode, setCountryCode] = useState('');
  const [region, setRegion] = useState('');
  const [analyticsConsent, setAnalyticsConsent] = useState(false);
  const [consentedAt, setConsentedAt] = useState<string | null>(null);
  const [signals, setSignals] = useState<UserPreferenceSignal[]>([]);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletedNotice, setDeletedNotice] = useState(false);

  useEffect(() => {
    if (!userId) return;
    const demo = getMyDemographics(userId);
    setAgeGroup(demo.age_group);
    setGender(demo.gender);
    setCountryCode(demo.country_code);
    setRegion(demo.region);
    setAnalyticsConsent(demo.analytics_consent);
    setConsentedAt(demo.consented_at);
    setSignals(getMyPreferenceSignals(userId));
  }, [userId]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = saveMyDemographics(userId, {
      age_group: ageGroup,
      gender,
      country_code: countryCode,
      region,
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
    setRegion(cleared.region);
    setAnalyticsConsent(false);
    setConsentedAt(null);
    setSignals([]);
    setConfirmDelete(false);
    setDeletedNotice(true);
    window.setTimeout(() => setDeletedNotice(false), 3200);
  };

  return (
    <div className="space-y-5">
      {/* Demographics & Consent Form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl bg-surface border border-line p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-line">
          <div>
            <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
              <ShieldCheck size={18} className="text-accent" />
              <span>Demographics &amp; Analytics Consent</span>
            </h2>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              Stored privately for your account only. Never displayed on your public profile.
            </p>
          </div>
          {consentedAt && analyticsConsent ? (
            <span className="text-xs font-semibold text-accent-soft shrink-0">
              Opted in · {formatDate(consentedAt)}
            </span>
          ) : (
            <span className="text-xs font-medium text-muted shrink-0">Analytics off</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="priv-age"
              className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
            >
              Age Group
            </label>
            <select
              id="priv-age"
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
              htmlFor="priv-gender"
              className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
            >
              Gender
            </label>
            <select
              id="priv-gender"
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

          <div>
            <label
              htmlFor="priv-country"
              className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
            >
              Country
            </label>
            <select
              id="priv-country"
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-surface-2 border border-line text-sm text-ink focus:outline-none focus:border-accent"
            >
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.value || 'none'} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="priv-region"
              className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
            >
              Approx. Region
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

        {/* Explicit Consent Switch */}
        <div className="rounded-xl bg-surface-2 border border-line p-4">
          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div className="space-y-1">
              <span className="text-sm font-semibold text-ink block">
                Participate in anonymized preference research
              </span>
              <span className="text-xs text-muted block leading-relaxed">
                When enabled, votes on research-classified battles help form k-anonymous cohort
                insights (minimum 10 respondents per group). Turning this off immediately removes
                your stored preference signals.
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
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
            className="h-11 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-sm font-semibold transition-colors shadow-sm"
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
            className="h-11 px-4 rounded-xl border border-red-500/40 text-red-400 hover:bg-red-500/10 text-xs font-semibold flex items-center justify-center gap-2 shrink-0 transition-colors"
          >
            <Trash2 size={14} />
            <span>Revoke &amp; Delete</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="h-10 px-3.5 rounded-xl bg-surface-2 border border-line text-xs font-semibold text-muted hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteAll}
              className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold"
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
