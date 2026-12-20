'use client';

import { useParams, usePathname, useRouter as useNextRouter, useSearchParams } from 'next/navigation';
import {
  cloneElement, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef,
  type MouseEvent, type ReactElement, type ReactNode,
} from 'react';

type Param = string | number | undefined;
type Href = string | { pathname: string; params?: Record<string, Param> };
type Navigation = {
  push: (href: Href) => void;
  replace: (href: Href) => void;
  back: () => void;
  canGoBack: () => boolean;
  redirect: (href: Href) => void;
};

const NavigationContext = createContext<Navigation | null>(null);
const historyDepthKey = '__lyzanaNavigationDepth';

function resolveHref(href: Href) {
  if (typeof href === 'string') return href;

  const params = { ...href.params };
  const path = href.pathname.replace(/\[([^/\]]+)\]/g, (_, key: string) => {
    const value = params[key];
    delete params[key];
    if (value === undefined) throw new Error('Missing Lyzana route parameter: ' + key);
    return encodeURIComponent(value);
  });
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.append(key, String(value));
  }
  const search = query.toString();
  return search ? path + '?' + search : path;
}

export function NavigationProvider({ children }: { children: ReactNode }) {
  const next = useNextRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const pending = useRef<{ url: string; depth: number } | null>(null);
  const goingBack = useRef(false);

  // Preserve the entry depth across browser back/forward. A direct load starts at depth zero.
  useLayoutEffect(() => {
    const destination = pending.current;
    if (destination?.url === window.location.href) {
      window.history.replaceState({ ...window.history.state, [historyDepthKey]: destination.depth }, '');
      pending.current = null;
    }
  }, [pathname, search]);

  useEffect(() => {
    function restoreHistory() {
      pending.current = null;
      goingBack.current = false;
    }

    window.addEventListener('popstate', restoreHistory);
    return () => window.removeEventListener('popstate', restoreHistory);
  }, []);

  const navigation = useMemo<Navigation>(() => {
    function depth() {
      return (window.history.state?.[historyDepthKey] as number | undefined) ?? 0;
    }

    function navigate(href: Href, replace: boolean) {
      const path = resolveHref(href);
      if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
        throw new Error('Lyzana navigation needs a local path.');
      }

      const url = new URL(path, window.location.origin).href;
      if (url === window.location.href) return;

      pending.current = { url, depth: depth() + (replace ? 0 : 1) };
      if (replace) next.replace(path);
      else next.push(path);
    }

    return {
      push: (href) => navigate(href, false),
      replace: (href) => navigate(href, true),
      back() {
        pending.current = null;
        goingBack.current = true;
        next.back();
      },
      canGoBack: () => depth() > 0,
      redirect(href) {
        if (!pending.current && !goingBack.current) navigate(href, true);
      },
    };
  }, [next]);

  return <NavigationContext.Provider value={navigation}>{children}</NavigationContext.Provider>;
}

export function useRouter() {
  const navigation = useContext(NavigationContext);
  if (!navigation) throw new Error('Lyzana navigation needs a NavigationProvider.');
  return navigation;
}

export function useLocalSearchParams<T>() {
  const params = useParams();
  const search = useSearchParams();
  const query = new Map<string, string | string[]>();
  if (search) {
    for (const key of search.keys()) {
      const values = search.getAll(key);
      query.set(key, values.length === 1 ? values[0] : values);
    }
  }
  return { ...Object.fromEntries(query), ...params } as T;
}

export function Redirect({ href }: { href: Href }) {
  const router = useRouter();
  const path = resolveHref(href);
  useEffect(() => {
    // Let the screen's submit handler finish explicit navigation before its guard runs.
    const source = window.location.href;
    const frame = window.requestAnimationFrame(() => {
      if (window.location.href === source) router.redirect(path);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [path, router]);
  return null;
}

type LinkChildProps = { href?: string; onPress?: (event: MouseEvent) => void };

export function Link({ href, children }: {
  href: Href;
  asChild: true;
  children: ReactElement<LinkChildProps>;
}) {
  const router = useRouter();
  const path = resolveHref(href);
  function open(event: MouseEvent) {
    children.props.onPress?.(event);
    if (event.defaultPrevented || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    router.push(path);
  }

  return cloneElement(children, { href: path, onPress: open });
}

function Screen({ options }: { options: { title: string; gestureEnabled?: boolean } }) {
  const { title } = options;
  useEffect(() => {
    document.title = title;
  }, [title]);
  return null;
}

export const Stack = { Screen };
