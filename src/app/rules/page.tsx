"use client";

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Award, ShieldCheck, Zap, Trophy, Gift, CheckCircle2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';

const RULES_ITEMS = [
  {
    icon: Zap,
    title: '1. One Vote Per Round',
    body: 'Members may cast one vote per match or duel. Your selection is active immediately and can be switched or undone at any point before the round closes.',
  },
  {
    icon: ShieldCheck,
    title: '2. Reputation-Weighted Voting',
    body: 'Verified community members earn higher Trust Index weighting over time through consistent participation. Automated or coordinated bot spikes are filtered out with zero weight.',
  },
  {
    icon: Award,
    title: '3. Daily Cycle Advancement',
    body: 'Scheduled tournament rounds advance daily at 06:00 UTC. Top-ranked entries in each group automatically progress to the next knockout tier.',
  },
  {
    icon: CheckCircle2,
    title: '4. Originality & Integrity',
    body: 'All submitted photography and creative works must be original or properly credited. Watermarks, plagiarism, or undisclosed synthetic media lead to disqualification.',
  },
];

const TRUST_TIERS = [
  { name: 'Newcomer', range: '0 – 199', weight: '0.5×' },
  { name: 'Verified', range: '200 – 499', weight: '1.0×' },
  { name: 'Trusted', range: '500 – 799', weight: '1.5×' },
  { name: 'Curator', range: '800 – 1000', weight: '2.0×' },
];

export default function RulesPage() {
  return (
    <div className="min-h-screen bg-bg text-ink font-sans">
      <PageHeader title="Rules & Prizes" backHref="/" />

      <PageShell size="wide" className="space-y-6 lg:space-y-8">
        {/* Editorial Hero Header */}
        <section className="rounded-2xl p-6 sm:p-8 bg-surface border border-line relative overflow-hidden">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent flex items-center gap-2">
            <Trophy size={15} className="shrink-0" />
            <span>Official Standards · Tournament Code</span>
          </p>
          <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-ink tracking-tight mt-2 max-w-2xl leading-tight">
            Fair Play, Weighted Trust &amp; Verified Prize Pools
          </h1>
          <p className="text-sm sm:text-base text-muted leading-relaxed mt-3 max-w-2xl">
            Every contest and 1v1 duel on Opinion Net runs on transparent community voting protected by anti-fraud scoring and escrow-backed sponsorships.
          </p>
        </section>

        {/* Dual-Mode 12-Col Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 card-gap lg:gap-8 items-start">
          {/* Left: Competition Rules */}
          <section className="lg:col-span-7 space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted px-0.5">
              Competition Rules
            </h2>

            <div className="rounded-2xl bg-surface border border-line divide-y divide-line">
              {RULES_ITEMS.map(({ icon: Icon, title, body }) => (
                <div key={title} className="p-5 sm:p-6 flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-accent/12 border border-accent/25 text-accent flex items-center justify-center shrink-0 mt-0.5">
                    <Icon size={18} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base sm:text-lg font-bold text-ink">
                      {title}
                    </h3>
                    <p className="text-xs sm:text-sm text-muted leading-relaxed mt-1">
                      {body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Right: Prizes & Trust Tiers (Sticky on Desktop) */}
          <aside className="lg:col-span-5 lg-sticky space-y-5">
            {/* Prize Pool Card */}
            <div className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted px-0.5">
                Prizes &amp; Sponsorships
              </h2>

              <div className="rounded-2xl bg-surface border border-line p-5 sm:p-6 space-y-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-surface-2 border border-line text-accent flex items-center justify-center shrink-0">
                    <Gift size={18} />
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-ink">
                      Sponsored Prize Funds
                    </h3>
                    <p className="text-xs sm:text-sm text-muted leading-relaxed mt-1">
                      Released within 7 days of final round verification via verified payout channels.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 card-gap pt-1 text-center">
                  <div className="p-3 rounded-xl bg-bg border border-accent/35">
                    <span className="text-accent text-xs font-bold block font-display">1st Place</span>
                    <span className="text-sm text-ink font-bold block mt-1 tabular-nums">60%</span>
                    <span className="text-[11px] text-muted block">of pool</span>
                  </div>
                  <div className="p-3 rounded-xl bg-bg border border-line">
                    <span className="text-ink text-xs font-bold block font-display">2nd Place</span>
                    <span className="text-sm text-ink font-bold block mt-1 tabular-nums">25%</span>
                    <span className="text-[11px] text-muted block">of pool</span>
                  </div>
                  <div className="p-3 rounded-xl bg-bg border border-line">
                    <span className="text-muted text-xs font-bold block font-display">3rd Place</span>
                    <span className="text-sm text-muted font-bold block mt-1 tabular-nums">15%</span>
                    <span className="text-[11px] text-faint block">of pool</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Trust Index Tiers */}
            <div className="rounded-2xl bg-surface border border-line p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-ink">
                  Trust Index Weighting
                </h3>
                <span className="text-xs text-muted">0 – 1000 scale</span>
              </div>

              <div className="divide-y divide-line">
                {TRUST_TIERS.map((tier) => (
                  <div
                    key={tier.name}
                    className="py-2.5 flex items-center justify-between text-xs sm:text-sm"
                  >
                    <span className="font-semibold text-ink">{tier.name}</span>
                    <span className="text-muted tabular-nums">{tier.range}</span>
                    <span className="font-bold text-accent tabular-nums">{tier.weight}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* CTA */}
            <Link
              href="/"
              className="w-full py-3.5 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition-all"
            >
              <span>Explore Live Contests</span>
              <ArrowRight size={16} />
            </Link>
          </aside>
        </div>
      </PageShell>
    </div>
  );
}
