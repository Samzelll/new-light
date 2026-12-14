"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Lock, ShieldCheck, Tag } from 'lucide-react';
import {
  canViewHiddenAnalyticsTags,
  type UserRole,
} from '@/constants/permissions';
import {
  buildAnonymizedAnalyticsReports,
  fetchAnonymizedAnalyticsReports,
  getAllContestAnalyticsMeta,
} from '@/services/analyticsService';
import {
  ANALYTICS_DOMAIN_LABELS,
  MIN_ANONYMOUS_COHORT_K,
  type AnonymizedCohortBreakdown,
  type AnonymizedDimensionReport,
} from '@/types/analytics';

export interface AnalyticsInsightsPanelProps {
  viewerRole: UserRole | string | null | undefined;
}

type CohortSlice = 'age' | 'gender' | 'region';

export function AnalyticsInsightsPanel({ viewerRole }: AnalyticsInsightsPanelProps) {
  const [trustedOnly, setTrustedOnly] = useState(false);
  const [slice, setSlice] = useState<CohortSlice>('age');

  const canSeeHiddenTags = canViewHiddenAnalyticsTags(viewerRole);

  const fallbackReports = useMemo(
    () => buildAnonymizedAnalyticsReports(viewerRole, { trustedOnly }),
    [viewerRole, trustedOnly]
  );
  const [reports, setReports] = useState<AnonymizedDimensionReport[]>(fallbackReports);

  useEffect(() => {
    let active = true;
    setReports(fallbackReports);
    fetchAnonymizedAnalyticsReports(viewerRole, { trustedOnly })
      .then((liveReports) => {
        if (active && liveReports.length > 0) {
          setReports(liveReports);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [viewerRole, trustedOnly, fallbackReports]);

  const classifiedContests = useMemo(() => {
    if (!canSeeHiddenTags) return [];
    return Object.entries(getAllContestAnalyticsMeta()).filter(
      ([, meta]) => meta.analytics_enabled
    );
  }, [canSeeHiddenTags]);

  const renderCohortRows = (cohorts: AnonymizedCohortBreakdown[]) => (
    <div className="space-y-3">
      {cohorts.map((cohort) => {
        if (cohort.maskedForPrivacy) {
          return (
            <div
              key={cohort.cohortLabel}
              className="rounded-xl bg-surface-2 border border-line px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted"
            >
              <span className="font-semibold text-ink">{cohort.cohortLabel}</span>
              <span className="inline-flex items-center gap-1.5 text-faint">
                <Lock size={12} />
                <span>
                  &lt; {MIN_ANONYMOUS_COHORT_K} respondents · Masked for k-anonymity
                </span>
              </span>
            </div>
          );
        }

        const primary = cohort.traitShares[0];
        const secondary = cohort.traitShares[1];

        return (
          <div
            key={cohort.cohortLabel}
            className="rounded-xl bg-surface-2 border border-line p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink">{cohort.cohortLabel}</span>
              <span className="text-muted tabular-nums">
                {cohort.totalRespondents.toLocaleString('en-US')} consented respondents
              </span>
            </div>

            {primary && secondary && (
              <>
                <div className="w-full h-2.5 rounded-full bg-bg overflow-hidden flex">
                  <div
                    className="h-full bg-side-a transition-all duration-500"
                    style={{ width: `${primary.percent}%` }}
                  />
                  <div
                    className="h-full bg-side-b transition-all duration-500"
                    style={{ width: `${secondary.percent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-accent-soft font-semibold">
                    {primary.trait} · {primary.percent}%
                  </span>
                  <span className="text-side-b font-semibold">
                    {secondary.trait} · {secondary.percent}%
                  </span>
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="rounded-2xl bg-surface border border-line p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
            <BarChart3 size={18} className="text-accent" />
            <span>Anonymized Preference Analytics</span>
          </h2>
          <p className="text-xs text-muted leading-relaxed">
            Strict opt-in consent and k-anonymity (minimum {MIN_ANONYMOUS_COHORT_K} respondents per
            cohort). Individual voters and PII are never exposed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Slice Switcher */}
          <div className="inline-flex rounded-xl bg-surface-2 border border-line p-1">
            {(
              [
                { id: 'age', label: 'Age' },
                { id: 'gender', label: 'Gender' },
                { id: 'region', label: 'Region' },
              ] as Array<{ id: CohortSlice; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSlice(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  slice === tab.id
                    ? 'bg-accent text-on-accent'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Trusted Voters Filter */}
          <label className="inline-flex items-center gap-2 h-10 px-3.5 rounded-xl bg-surface-2 border border-line text-xs font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={trustedOnly}
              onChange={(e) => setTrustedOnly(e.target.checked)}
              className="h-4 w-4 accent-[#c9a87c] rounded cursor-pointer"
            />
            <span>Trusted Voters Only</span>
          </label>
        </div>
      </div>

      {/* Reports Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {reports.map((report) => {
          const cohorts =
            slice === 'age'
              ? report.byAgeGroup
              : slice === 'gender'
              ? report.byGender
              : report.byRegion;

          return (
            <section
              key={report.dimension}
              className="rounded-2xl bg-surface border border-line p-5 space-y-4"
            >
              <div className="space-y-1.5 border-b border-line pb-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-wider">
                  <span className="font-semibold text-accent">
                    {ANALYTICS_DOMAIN_LABELS[report.domain] || report.domain}
                  </span>
                  <span className="text-muted tabular-nums">
                    {report.totalConsentedVotes.toLocaleString('en-US')} consented votes
                  </span>
                </div>
                <h3 className="font-display text-base sm:text-lg font-bold text-ink">
                  {report.title}
                </h3>

                {/* Hidden Developer Tags — STRICTLY rendered for Developer / Admin only */}
                {canSeeHiddenTags && report.hiddenDevTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-muted">
                    <Tag size={12} className="text-accent shrink-0" />
                    <span className="font-semibold text-accent-soft">Dev Tags:</span>
                    <span className="font-mono text-muted">
                      {report.hiddenDevTags.join(' · ')}
                    </span>
                  </div>
                )}
              </div>

              {renderCohortRows(cohorts)}
            </section>
          );
        })}
      </div>

      {/* Developer/Admin Registry of Research-Classified Battles */}
      {canSeeHiddenTags && classifiedContests.length > 0 && (
        <div className="rounded-2xl bg-surface border border-line p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-ink flex items-center gap-2">
              <ShieldCheck size={16} className="text-accent" />
              <span>Hidden Analytics Classification Registry (Developer / Admin Only)</span>
            </h3>
            <span className="text-xs text-muted">{classifiedContests.length} active</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {classifiedContests.map(([contestId, meta]) => (
              <div
                key={contestId}
                className="rounded-xl bg-surface-2 border border-line p-3.5 space-y-1.5 text-xs"
              >
                <p className="font-mono text-[11px] text-accent truncate">{contestId}</p>
                <p className="font-semibold text-ink">
                  {meta.signal_dimension || 'unassigned_dimension'}
                </p>
                <p className="text-muted">
                  Domain:{' '}
                  {meta.analytics_domain
                    ? ANALYTICS_DOMAIN_LABELS[meta.analytics_domain]
                    : '—'}
                </p>
                {meta.side_a_trait && meta.side_b_trait && (
                  <p className="text-muted">
                    Traits: <span className="text-ink">{meta.side_a_trait}</span> vs{' '}
                    <span className="text-ink">{meta.side_b_trait}</span>
                  </p>
                )}
                {meta.hidden_dev_tags && meta.hidden_dev_tags.length > 0 && (
                  <p className="font-mono text-[11px] text-faint truncate">
                    #{meta.hidden_dev_tags.join(' #')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default AnalyticsInsightsPanel;
