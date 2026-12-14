import { Suspense } from 'react';
import type { Metadata } from 'next';
import ContestPageClient from './ContestPageClient';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { getContestByIdDb } from '@/db/repositories';

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const id = params?.id;
  if (!id) {
    return {
      title: 'Competition — Opinion Net',
      description: 'Discover visual battles and photo contests on Opinion Net.',
    };
  }

  try {
    const contest = await getContestByIdDb(id);
    if (!contest) {
      return {
        title: 'Competition Not Found — Opinion Net',
        description: 'Explore active visual competitions and 1v1 battles on Opinion Net.',
      };
    }

    const contestId = String(contest.id || id);
    const contestTitle = typeof contest.title === 'string' && contest.title ? contest.title : 'Competition';
    const contestDesc = typeof contest.description === 'string' ? contest.description : '';
    const contestStatus = typeof contest.status === 'string' ? contest.status : 'active';
    const entriesCount = typeof contest.participants_count === 'number' ? contest.participants_count : 0;
    const votesCount = typeof contest.votes_count === 'number' ? contest.votes_count : 0;

    const baseUrl = (process.env.APP_URL || '').replace(/\/$/, '');
    const pageUrl = baseUrl ? `${baseUrl}/contest/${contestId}` : `/contest/${contestId}`;
    const rawCoverStr = typeof contest.cover_url === 'string' ? contest.cover_url.trim() : '';
    const rawCover =
      rawCoverStr && !rawCoverStr.startsWith('data:')
        ? rawCoverStr
        : '/img/contests/tennis_court.jpg';
    const imageUrl =
      rawCover.startsWith('http://') || rawCover.startsWith('https://')
        ? rawCover
        : baseUrl
        ? `${baseUrl}${rawCover.startsWith('/') ? rawCover : `/${rawCover}`}`
        : rawCover;

    const phaseLabel =
      contestStatus === 'completed'
        ? 'Official Results'
        : contestStatus === 'registration'
        ? 'Registration Open'
        : 'Live Voting';
    const title = `${contestTitle} · ${phaseLabel} — Opinion Net`;
    const description =
      contestDesc.slice(0, 160) ||
      `${entriesCount} entries · ${votesCount} votes. Cast your trust-weighted vote on Opinion Net.`;

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        url: pageUrl,
        siteName: 'Opinion Net',
        type: 'website',
        images: [{ url: imageUrl, width: 1200, height: 630, alt: contestTitle }],
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: [imageUrl],
      },
    };
  } catch {
    return {
      title: 'Competition — Opinion Net',
      description: 'Vote in curated photography battles and community contests on Opinion Net.',
    };
  }
}

export default function ContestPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams?: { from?: string };
}) {
  return (
    <Suspense fallback={<PageLoader fullScreen />}>
      <ContestPageClient id={params?.id} initialFrom={searchParams?.from} />
    </Suspense>
  );
}
