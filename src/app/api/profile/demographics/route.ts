import { NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import {
  getUserDemographicsDb,
  listMyPreferenceSignalsDb,
  revokeAndDeleteDemographicsDb,
  saveUserDemographicsDb,
} from '@/db/repositories';
import type { AgeGroup, GenderOption } from '@/types/analytics';

export const dynamic = 'force-dynamic';

const VALID_AGE_GROUPS = new Set<string>([
  '13-17',
  '18-24',
  '25-34',
  '35-44',
  '45-54',
  '55+',
  'prefer_not_to_say',
]);

const VALID_GENDERS = new Set<string>([
  'female',
  'male',
  'non_binary',
  'prefer_not_to_say',
]);

export async function GET(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const [demographics, signals] = await Promise.all([
      getUserDemographicsDb(authCtx.uid),
      listMyPreferenceSignalsDb(authCtx.uid),
    ]);
    return NextResponse.json({ data: { demographics, signals } });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('GET /api/profile/demographics error:', err);
    return NextResponse.json(
      { error: 'Failed to load privacy settings.' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const body = (await req.json()) as Record<string, unknown>;

    const ageGroup =
      typeof body.age_group === 'string' && VALID_AGE_GROUPS.has(body.age_group)
        ? (body.age_group as AgeGroup)
        : undefined;
    const gender =
      typeof body.gender === 'string' && VALID_GENDERS.has(body.gender)
        ? (body.gender as GenderOption)
        : undefined;

    const saved = await saveUserDemographicsDb(authCtx.uid, {
      age_group: ageGroup,
      gender,
      country_code: typeof body.country_code === 'string' ? body.country_code : undefined,
      region: typeof body.region === 'string' ? body.region : undefined,
      onboarding_completed:
        typeof body.onboarding_completed === 'boolean'
          ? body.onboarding_completed
          : undefined,
      analytics_consent:
        typeof body.analytics_consent === 'boolean'
          ? body.analytics_consent
          : undefined,
    });

    return NextResponse.json({ data: saved });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('PUT /api/profile/demographics error:', err);
    return NextResponse.json(
      { error: 'Failed to save demographics and consent.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const cleared = await revokeAndDeleteDemographicsDb(authCtx.uid);
    return NextResponse.json({ data: cleared });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('DELETE /api/profile/demographics error:', err);
    return NextResponse.json(
      { error: 'Failed to delete analytics data.' },
      { status: 500 }
    );
  }
}
