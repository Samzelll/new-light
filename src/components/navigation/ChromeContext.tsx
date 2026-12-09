'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';

type Chrome = {
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  filtersOpen: boolean;
  openFilters: () => void;
  closeFilters: () => void;
  activeFilterCount: number;
  setActiveFilterCount: (n: number) => void;
  canGoBack: boolean;
  goBack: (fallbackHref?: string) => void;
};

const ChromeContext = createContext<Chrome | null>(null);

function getCurrentFullRoute(pathname: string): string {
  if (typeof window === 'undefined') return pathname;
  return `${window.location.pathname}${window.location.search}`;
}

export function ChromeProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [activeFilterCount, setActiveFilterCount] = useState(0);

  // Track in-app navigation history so Back returns reliably to the exact previous page
  const historyStackRef = useRef<string[]>([]);
  const isPoppingRef = useRef(false);
  const [canGoBack, setCanGoBack] = useState(false);

  useEffect(() => {
    const currentRoute = getCurrentFullRoute(pathname);
    const stack = historyStackRef.current;

    if (isPoppingRef.current) {
      isPoppingRef.current = false;
      // Ensure top matches actual destination after browser back
      if (stack.length === 0 || stack[stack.length - 1] !== currentRoute) {
        const existingIdx = stack.lastIndexOf(currentRoute);
        if (existingIdx >= 0) {
          stack.length = existingIdx + 1;
        } else {
          stack.push(currentRoute);
        }
      }
      setCanGoBack(stack.length > 1);
      return;
    }

    if (stack.length === 0 || stack[stack.length - 1] !== currentRoute) {
      stack.push(currentRoute);
      if (stack.length > 40) {
        stack.shift();
      }
    }
    setCanGoBack(stack.length > 1);
  }, [pathname]);

  // Also sync when browser native back/forward (popstate) happens
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const currentRoute = `${window.location.pathname}${window.location.search}`;
      const stack = historyStackRef.current;
      const idx = stack.lastIndexOf(currentRoute);
      if (idx >= 0) {
        stack.length = idx + 1;
      } else {
        stack.push(currentRoute);
      }
      setCanGoBack(stack.length > 1);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const goBack = useCallback(
    (fallbackHref = '/') => {
      const stack = historyStackRef.current;
      if (stack.length > 1) {
        isPoppingRef.current = true;
        stack.pop();
        setCanGoBack(stack.length > 1);
        router.back();
        return;
      }

      // Check same-origin referrer as secondary safety net when landing after a soft reload
      if (
        typeof window !== 'undefined' &&
        window.history.length > 1 &&
        document.referrer &&
        document.referrer.startsWith(window.location.origin)
      ) {
        isPoppingRef.current = true;
        router.back();
        return;
      }

      router.push(fallbackHref);
    },
    [router]
  );

  const openDrawer = useCallback(() => {
    setFiltersOpen(false);
    setDrawerOpen(true);
  }, []);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const openFilters = useCallback(() => {
    setDrawerOpen(false);
    setFiltersOpen(true);
  }, []);

  const closeFilters = useCallback(() => setFiltersOpen(false), []);

  const value = useMemo(
    () => ({
      drawerOpen,
      openDrawer,
      closeDrawer,
      filtersOpen,
      openFilters,
      closeFilters,
      activeFilterCount,
      setActiveFilterCount,
      canGoBack,
      goBack,
    }),
    [
      drawerOpen,
      openDrawer,
      closeDrawer,
      filtersOpen,
      openFilters,
      closeFilters,
      activeFilterCount,
      canGoBack,
      goBack,
    ]
  );

  return (
    <ChromeContext.Provider value={value}>{children}</ChromeContext.Provider>
  );
}

export function useChrome() {
  const v = useContext(ChromeContext);
  if (!v) throw new Error('useChrome must be used inside ChromeProvider');
  return v;
}
