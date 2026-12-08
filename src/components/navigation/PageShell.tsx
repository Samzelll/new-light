import type { ReactNode } from 'react';

const SIZES = {
  narrow: 'max-w-lg',
  medium: 'max-w-3xl',
  wide: 'max-w-[1320px]',
  full: 'max-w-[1600px]',
} as const;

export function PageShell({
  size = 'wide',
  className = '',
  children,
}: {
  size?: keyof typeof SIZES;
  className?: string;
  children: ReactNode;
}) {
  return (
    <main
      className={`mx-auto w-full ${SIZES[size]} page-edge-pad pb-20 pt-2 md:pt-5 lg:pt-6 ${className}`}
    >
      {children}
    </main>
  );
}

export default PageShell;
