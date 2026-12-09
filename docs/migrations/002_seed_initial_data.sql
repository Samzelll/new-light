-- =============================================================================
-- Opinion Net — Initial Seed Data for a Brand-New Empty PostgreSQL Database
-- Version: 002
-- Prerequisite: Run 001_opinion_net_postgresql.sql first.
-- Safe to re-run: Every INSERT uses ON CONFLICT DO NOTHING (100% idempotent).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Core Categories
-- -----------------------------------------------------------------------------

INSERT INTO categories (id, name, slug, icon_url, sort_order) VALUES
  ('cat-all',          'All',             'all',          NULL, 0),
  ('cat-portrait',     'Portrait',        'portrait',     NULL, 1),
  ('cat-street',       'Street & Sports', 'street',       NULL, 2),
  ('cat-nature',       'Landscape',       'nature',       NULL, 3),
  ('cat-architecture', 'Architecture',    'architecture', NULL, 4),
  ('cat-creative',     'Art & Concept',   'creative',     NULL, 5)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. System Editorial Account (Owner of starter catalog contests)
--    Note: Replace or promote your real Google account after first Google sign-in:
--    UPDATE users SET role = 'developer' WHERE email = 'YOUR_EMAIL@gmail.com';
-- -----------------------------------------------------------------------------

INSERT INTO users (
  firebase_uid,
  email,
  username,
  display_name,
  avatar_url,
  bio,
  role,
  subscription_tier,
  show_participations
) VALUES (
  'sys-opinion-net-editorial',
  'editorial@opinionnet.local',
  'opinion_editorial',
  'Opinion Net Editorial',
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&h=200&fit=crop&crop=faces',
  'Official curated competitions and visual arenas on Opinion Net.',
  'developer',
  'pro',
  TRUE
)
ON CONFLICT (firebase_uid) DO NOTHING;

INSERT INTO user_trust (user_uid, score, level, days_active, contests_voted, vote_diversity)
VALUES ('sys-opinion-net-editorial', 5.00, 'senior', 30, 0, 1.000)
ON CONFLICT (user_uid) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Starter Contests & Battles
--    Includes:
--    - Multi-round Standard contests (swiss_enabled = TRUE, group_size = 4)
--    - 1v1 Visual Battles (community & research_preference with hidden_dev_tags)
--    - Hall of Fame (eternal) & Completed showcase contest
-- -----------------------------------------------------------------------------

INSERT INTO contests (
  id, title, description, rules, type, status, visibility, category_id,
  cover_url, max_participants, group_size,
  swiss_enabled, swiss_rounds_total, current_round,
  purpose, analytics_enabled, analytics_domain, signal_dimension,
  hidden_dev_tags, side_a_trait, side_b_trait,
  registration_start, registration_end, voting_start, voting_end,
  created_by, is_featured
) VALUES
  (
    'contest-glamour',
    'MISS GLAMOUR',
    'Annual contest for portrait and high-fashion photography.',
    E'Original studio or street portrait photography.\nOne entry submission per verified author.\nNo heavy synthetic AI modifications or filters.',
    'standard', 'active', 'public', 'cat-portrait',
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=1080&q=80',
    128, 4,
    TRUE, 3, 1,
    'community', FALSE, NULL, NULL,
    '[]'::jsonb, NULL, NULL,
    '2026-09-10T00:00:00Z', '2026-09-20T00:00:00Z', '2026-09-21T06:00:00Z', '2026-12-30T06:00:00Z',
    'sys-opinion-net-editorial', TRUE
  ),
  (
    'contest-tennis-apply',
    'TENNIS OPEN CUP',
    'Open registration for the Autumn Court Action and sports photography cup.',
    E'Original sports photography captured on court.\nHigh-resolution JPG or PNG (2000px+).\nOne submission per registered entrant.',
    'standard', 'registration', 'public', 'cat-street',
    'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?w=1080&q=80',
    64, 4,
    TRUE, 3, 0,
    'community', FALSE, NULL, NULL,
    '[]'::jsonb, NULL, NULL,
    '2026-09-25T00:00:00Z', '2026-12-15T00:00:00Z', '2026-12-16T06:00:00Z', '2027-01-12T06:00:00Z',
    'sys-opinion-net-editorial', TRUE
  ),
  (
    'contest-design-ideas',
    'DESIGN OF IDEAS',
    'Conceptual 3D design, architecture, and structural aesthetics competition. Apply now.',
    E'Original 3D concept or architectural vision.\nCrisp high-definition renders and a concise brief.\nMaximum 1 submission per creator.',
    'standard', 'registration', 'public', 'cat-architecture',
    '/img/contests/design_ideas.jpg',
    96, 4,
    TRUE, 3, 0,
    'community', FALSE, NULL, NULL,
    '[]'::jsonb, NULL, NULL,
    '2026-09-26T00:00:00Z', '2026-12-20T00:00:00Z', '2026-12-21T06:00:00Z', '2027-01-18T06:00:00Z',
    'sys-opinion-net-editorial', TRUE
  ),
  (
    'contest-nature-stars',
    'MAJESTIC NATURE',
    'Misty peaks, untamed forests, and raw natural elements captured by adventurous travelers.',
    E'Wild nature without heavy human alteration.\nAuthentic travel captures only.\nTournament groups of 4 entries.',
    'eternal', 'active', 'public', 'cat-nature',
    'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=1080&q=80',
    64, 4,
    FALSE, 1, 1,
    'community', FALSE, NULL, NULL,
    '[]'::jsonb, NULL, NULL,
    '2026-09-15T00:00:00Z', '2026-09-25T00:00:00Z', '2026-09-26T06:00:00Z', NULL,
    'sys-opinion-net-editorial', TRUE
  ),
  (
    'contest-battle-01',
    'MANHATTAN SUNSET VS NEON SHINJUKU',
    'Head-to-head urban photography battle between twilight silhouettes and neon rain.',
    E'1v1 live duel.\nOne vote per user.\nTrust-weighted live percentage split.',
    'battle', 'active', 'public', 'cat-street',
    'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=1080&q=80',
    2, 2,
    FALSE, 1, 1,
    'community', FALSE, NULL, NULL,
    '[]'::jsonb, NULL, NULL,
    NULL, NULL, '2026-09-22T06:00:00Z', NULL,
    'sys-opinion-net-editorial', TRUE
  ),
  (
    'contest-research-fastfood-01',
    'GOLDEN ARCHES VS CRISPY BUCKET',
    'Classic burger icon vs seasoned fried chicken legend — cast your vote for the ultimate quick-bite favorite.',
    E'1v1 preference battle.\nOne vote per user.\nAggregated insights respect strict k>=10 anonymity.',
    'battle', 'active', 'public', 'cat-creative',
    'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=1080&q=80',
    2, 2,
    FALSE, 1, 1,
    'research_preference', TRUE, 'food_beverage', 'fast_food_brand',
    '["qsr_benchmark", "brand_preference", "mcdonalds_vs_kfc"]'::jsonb,
    'mcdonalds', 'kfc',
    NULL, NULL, '2026-09-28T06:00:00Z', NULL,
    'sys-opinion-net-editorial', TRUE
  )
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. Starter Participants for Seeded Battles & Contests
-- -----------------------------------------------------------------------------

INSERT INTO participants (id, contest_id, user_uid, submission_data, status) VALUES
  (
    'part-battle-01-a',
    'contest-battle-01',
    'sys-opinion-net-editorial',
    '{"name":"Manhattan Sunset","photos":["https://images.unsplash.com/photo-1534430480872-3498386e7856?w=1200&q=85"],"description":"Warm twilight silhouettes rising above Midtown Manhattan."}'::jsonb,
    'approved'
  ),
  (
    'part-battle-01-b',
    'contest-battle-01',
    'sys-opinion-net-editorial',
    '{"name":"Neon Shinjuku","photos":["https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=1200&q=85"],"description":"Electric rain-slicked reflections under midnight Tokyo signage."}'::jsonb,
    'approved'
  ),
  (
    'part-fastfood-a',
    'contest-research-fastfood-01',
    'sys-opinion-net-editorial',
    '{"name":"McDonald''s","photos":["https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=1200&q=85"],"description":"Classic grilled burger and golden fries."}'::jsonb,
    'approved'
  ),
  (
    'part-fastfood-b',
    'contest-research-fastfood-01',
    'sys-opinion-net-editorial',
    '{"name":"KFC","photos":["https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?w=1200&q=85"],"description":"Crispy signature fried chicken bucket."}'::jsonb,
    'approved'
  ),
  (
    'part-glam-01',
    'contest-glamour',
    'sys-opinion-net-editorial',
    '{"name":"Flash in the Dark","photos":["https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=1200&q=85"],"description":"Studio portrait with hard specular flash and editorial styling."}'::jsonb,
    'approved'
  ),
  (
    'part-glam-02',
    'contest-glamour',
    'sys-opinion-net-editorial',
    '{"name":"Silk Glance","photos":["https://images.unsplash.com/photo-1517841905240-472988babdf9?w=1200&q=85"],"description":"Natural beauty lighting with silk fabrics and warm highlights."}'::jsonb,
    'approved'
  )
ON CONFLICT (id) DO NOTHING;

COMMIT;
