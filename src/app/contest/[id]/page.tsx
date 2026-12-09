import { Suspense } from 'react';
import ContestPageClient from './ContestPageClient';
import { PageLoader } from '@/components/common/LoadingSpinner';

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
