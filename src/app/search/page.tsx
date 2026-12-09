'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function SearchRedirectInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const q = (searchParams.get('q') || '').trim();
    router.replace(q ? `/?q=${encodeURIComponent(q)}` : '/', { scroll: false });
  }, [router, searchParams]);

  return <div className="min-h-dvh bg-bg" />;
}

export default function SearchRedirectPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <SearchRedirectInner />
    </Suspense>
  );
}
