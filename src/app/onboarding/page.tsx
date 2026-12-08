"use client";

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  ArrowLeft,
  X as XIcon,
  Check,
  Sparkles,
  Trophy,
  Camera,
  Zap,
  Palette,
  Layers,
  Trees,
} from 'lucide-react';

const SAMPLE_ENTRIES = [
  {
    id: 'sample-1',
    name: 'Night Court Reflections',
    author: '@kenji_lens',
    photo: '/img/contests/tennis_court.jpg',
    percent: 58,
  },
  {
    id: 'sample-2',
    name: 'Warm Studio Geometry',
    author: '@elena_studio',
    photo: '/img/contests/design_ideas.jpg',
    percent: 42,
  },
];

const CATEGORIES = [
  { id: 'photography', icon: Camera, label: 'Street & Portrait Photo', desc: 'Raw editorial photography' },
  { id: 'sports', icon: Zap, label: 'Movement & Sports', desc: 'High-energy athletic moments' },
  { id: 'art', icon: Palette, label: 'Digital Art & Illustration', desc: 'Original visual concepts' },
  { id: 'design', icon: Layers, label: '3D & Product Design', desc: 'Crafted industrial renders' },
  { id: 'nature', icon: Trees, label: 'Wild Nature & Landscapes', desc: 'Atmospheric natural scenes' },
];

export default function OnboardingPage() {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState(0);
  const [votedChoice, setVotedChoice] = useState<string | null>(null);
  const [selectedInterests, setSelectedInterests] = useState<string[]>(['photography', 'sports']);

  const handleExit = () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('onboarded', 'true');
      localStorage.setItem('opinion_net_onboarded', 'true');
      if (selectedInterests.length > 0) {
        localStorage.setItem('user_interests', JSON.stringify(selectedInterests));
      }
    }
    router.push('/?tab=battles');
  };

  const handleNext = () => {
    if (currentStep < 2) {
      setCurrentStep((prev) => prev + 1);
    } else {
      handleExit();
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const toggleInterest = (id: string) => {
    setSelectedInterests((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="min-h-screen bg-bg text-ink flex flex-col items-center justify-between p-4 sm:p-6 selection:bg-accent/30 font-sans">
      {/* Top Header */}
      <header className="w-full max-w-md md:max-w-2xl flex items-center justify-between pt-2 pb-2">
        <button
          type="button"
          onClick={handleExit}
          className="font-display text-lg font-bold tracking-tight text-ink hover:text-accent transition-colors"
        >
          Opinion Net
        </button>

        <button
          type="button"
          onClick={handleExit}
          className="text-xs font-semibold text-muted hover:text-ink px-3.5 py-2 rounded-full bg-surface hover:bg-surface-2 border border-line transition-colors flex items-center gap-1.5"
        >
          <span>Skip</span>
          <XIcon size={14} />
        </button>
      </header>

      {/* Main Interactive Stage */}
      <div className="w-full max-w-md md:max-w-2xl my-auto py-4">
        <AnimatePresence mode="wait">
          {/* STEP 1: INTERACTIVE FIRST VOTE */}
          {currentStep === 0 && (
            <motion.div
              key="step-0"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22 }}
              className="bg-surface border border-line rounded-2xl p-5 sm:p-8 shadow-xl"
            >
              <div className="flex items-center justify-between mb-3 text-xs">
                <span className="font-semibold uppercase tracking-[0.14em] text-accent">
                  Step 1 of 3 · First Vote
                </span>
                <span className="text-muted">Tap your pick below</span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight leading-tight font-display">
                Cast Your First Vote
              </h1>
              <p className="text-sm text-muted mt-1.5 mb-5">
                No bots or fake spikes. One tap decides who leads the duel.
              </p>

              <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-5">
                {SAMPLE_ENTRIES.map((entry) => {
                  const isSelected = votedChoice === entry.id;
                  return (
                    <div
                      key={entry.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setVotedChoice(entry.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setVotedChoice(entry.id);
                        }
                      }}
                      className={`relative aspect-[3/4] sm:aspect-[4/4] rounded-xl overflow-hidden cursor-pointer transition-all duration-200 border ${
                        isSelected
                          ? 'border-accent ring-2 ring-accent/35 scale-[0.99]'
                          : votedChoice
                          ? 'border-line opacity-65'
                          : 'border-line hover:border-line-strong active:scale-[0.98]'
                      }`}
                    >
                      <Image
                        src={entry.photo}
                        alt={entry.name}
                        fill
                        className="object-cover"
                        sizes="(max-width: 768px) 46vw, 300px"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#131110]/90 via-[#131110]/30 to-transparent pointer-events-none" />

                      {isSelected && (
                        <div className="absolute top-2.5 left-2.5 z-10 w-7 h-7 rounded-full bg-accent text-on-accent flex items-center justify-center shadow-md">
                          <Check size={14} strokeWidth={3} />
                        </div>
                      )}

                      <div className="absolute bottom-3 inset-x-3 z-10">
                        <div className="font-display text-sm sm:text-base font-bold text-ink truncate">
                          {entry.name}
                        </div>
                        <div className="text-xs text-ink/75 truncate">{entry.author}</div>
                        {votedChoice && (
                          <div className="mt-1 text-sm font-bold text-accent tabular-nums font-display">
                            {entry.percent}%
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {votedChoice ? (
                <div className="p-3.5 rounded-xl bg-bg border border-accent/30 flex items-center gap-3 animate-fade-in text-xs sm:text-sm">
                  <div className="w-9 h-9 rounded-lg bg-accent/15 flex items-center justify-center shrink-0">
                    <Sparkles size={16} className="text-accent" />
                  </div>
                  <div>
                    <div className="font-semibold text-ink">+1.0 Trust Weight Unlocked</div>
                    <div className="text-xs text-muted">
                      Your vote immediately shapes real-time tournament standings.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-bg border border-line text-center text-xs sm:text-sm text-muted">
                  Tap either photo above to preview live split results.
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 2: CHOOSE INTERESTS */}
          {currentStep === 1 && (
            <motion.div
              key="step-1"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22 }}
              className="bg-surface border border-line rounded-2xl p-5 sm:p-8 shadow-xl"
            >
              <div className="flex items-center justify-between mb-3 text-xs">
                <span className="font-semibold uppercase tracking-[0.14em] text-accent">
                  Step 2 of 3 · Personalization
                </span>
                <span className="text-muted tabular-nums">{selectedInterests.length} selected</span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight leading-tight font-display">
                Pick Your Interests
              </h1>
              <p className="text-sm text-muted mt-1.5 mb-5">
                We curate your contest grid and duel feed around the craft you enjoy.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {CATEGORIES.map((cat) => {
                  const Icon = cat.icon;
                  const isChecked = selectedInterests.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleInterest(cat.id)}
                      className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-all ${
                        isChecked
                          ? 'bg-surface-2 border-accent text-ink'
                          : 'bg-bg border-line text-muted hover:border-line-strong'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isChecked
                              ? 'bg-accent/15 text-accent'
                              : 'bg-surface text-muted'
                          }`}
                        >
                          <Icon size={17} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-ink truncate">{cat.label}</div>
                          <div className="text-xs text-muted truncate mt-0.5">{cat.desc}</div>
                        </div>
                      </div>

                      <div
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          isChecked
                            ? 'bg-accent border-accent text-on-accent'
                            : 'border-line-strong bg-surface'
                        }`}
                      >
                        {isChecked && <Check size={12} strokeWidth={3} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* STEP 3: READY */}
          {currentStep === 2 && (
            <motion.div
              key="step-2"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22 }}
              className="bg-surface border border-line rounded-2xl p-6 sm:p-8 shadow-xl text-center"
            >
              <div className="w-14 h-14 rounded-2xl bg-accent/15 border border-accent/30 flex items-center justify-center mx-auto mb-4 text-accent">
                <Trophy size={26} />
              </div>

              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent mb-2">
                Step 3 of 3 · Ready
              </p>

              <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight leading-tight font-display">
                Welcome to Opinion Net
              </h1>

              <p className="text-sm text-muted leading-relaxed mt-2 max-w-md mx-auto">
                Your personalized contest and battle arena is ready. Vote on daily duels, discover standout creators, or submit your own work.
              </p>

              <div className="mt-6 p-4 rounded-xl bg-bg border border-line text-left divide-y divide-line max-w-md mx-auto">
                <div className="py-2.5 flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-muted">Initial Status</span>
                  <span className="text-accent font-semibold">Verified Member</span>
                </div>
                <div className="py-2.5 flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-muted">Starting Weight</span>
                  <span className="text-ink font-semibold tabular-nums">1.0× Reputation</span>
                </div>
                <div className="py-2.5 flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-muted">Selected Interests</span>
                  <span className="text-accent-soft font-semibold tabular-nums">
                    {selectedInterests.length} Categories
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Step Indicator */}
        <div className="flex items-center justify-center gap-1.5 my-5">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                idx === currentStep ? 'w-7 bg-accent' : 'w-2 bg-line-strong'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Bottom CTA Row */}
      <footer className="w-full max-w-md md:max-w-2xl pb-4 flex items-center gap-3">
        {currentStep > 0 && (
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous step"
            className="h-12 px-5 rounded-xl bg-surface hover:bg-surface-2 text-muted hover:text-ink font-semibold text-sm flex items-center justify-center transition-colors border border-line"
          >
            <ArrowLeft size={16} />
          </button>
        )}
        <button
          type="button"
          onClick={handleNext}
          className="flex-1 h-12 px-6 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.99]"
        >
          <span>
            {currentStep === 2
              ? 'Enter Arena'
              : currentStep === 0 && !votedChoice
              ? 'Next'
              : 'Continue'}
          </span>
          <ArrowRight size={16} />
        </button>
      </footer>
    </div>
  );
}
