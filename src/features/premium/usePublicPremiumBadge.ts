import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';
import type { PremiumService, PublicPremiumBadge } from '../../services/types';

export const PUBLIC_BADGE_TTL_MS = 30_000;
interface CachedBadge {
  data?: PublicPremiumBadge;
  expiresAt: number;
  pending?: Promise<{ data: PublicPremiumBadge; expiresAt: number }>;
}

// Keep public badges separate from the authenticated user's benefits. Scope by
// viewer too, so a session switch never reuses an old authenticated request.
const caches = new WeakMap<PremiumService, Map<string, CachedBadge>>();
const MAX_BADGE_CACHE_ENTRIES = 1000;
const badgeKey = (viewer: string, userId: string) => JSON.stringify([viewer, userId]);

function readBadge(service: PremiumService, key: string, userId: string, force: boolean) {
  let cache = caches.get(service);
  if (!cache) {
    cache = new Map();
    caches.set(service, cache);
  }
  const current = cache.get(key);
  if (current?.pending) return current.pending;
  if (!force && current?.data && current.expiresAt > Date.now())
    return Promise.resolve({ data: current.data, expiresAt: current.expiresAt });
  const entry: CachedBadge = { expiresAt: Date.now() + PUBLIC_BADGE_TTL_MS };
  if (cache.size >= MAX_BADGE_CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, entry);
  entry.pending = Promise.resolve()
    .then(() => service.getPublicBadge(userId))
    .then((data) => {
      if (
        data?.userId !== userId ||
        typeof data.premium !== 'boolean' ||
        entry.expiresAt <= Date.now()
      )
        throw new Error('Respuesta de insignia Premium inválida o vencida');
      entry.data = data;
      return { data, expiresAt: entry.expiresAt };
    })
    .finally(() => {
      entry.pending = undefined;
    });
  return entry.pending;
}

async function readBadges(service: PremiumService, viewer: string, ids: string[], force: boolean) {
  let cache = caches.get(service);
  if (!cache) {
    cache = new Map();
    caches.set(service, cache);
  }
  const entries = new Map(ids.map((id) => [id, cache.get(badgeKey(viewer, id))]));
  const missing = ids.filter((id) => {
    const entry = entries.get(id);
    return !entry?.pending && (force || !entry?.data || entry.expiresAt <= Date.now());
  });
  for (let offset = 0; offset < missing.length; offset += 100) {
    const chunk = missing.slice(offset, offset + 100);
    const expiresAt = Date.now() + PUBLIC_BADGE_TTL_MS;
    const batch = Promise.resolve()
      .then(() => service.getPublicBadges(chunk))
      .then((data) => {
        if (
          !Array.isArray(data) ||
          data.length !== chunk.length ||
          new Set(data.map((item) => item?.userId)).size !== chunk.length ||
          data.some(
            (item) => !item || !chunk.includes(item.userId) || typeof item.premium !== 'boolean',
          ) ||
          expiresAt <= Date.now()
        )
          throw new Error('Respuesta de insignias inválida o vencida');
        return new Map(data.map((item) => [item.userId, item]));
      });
    for (const id of chunk) {
      const entry: CachedBadge = { expiresAt };
      if (cache.size >= MAX_BADGE_CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
      cache.set(badgeKey(viewer, id), entry);
      entries.set(id, entry);
      entry.pending = batch
        .then((data) => {
          entry.data = data.get(id)!;
          return { data: entry.data, expiresAt };
        })
        .finally(() => {
          entry.pending = undefined;
        });
    }
  }
  return Promise.all(
    ids.map((id) => {
      const entry = entries.get(id)!;
      return entry.pending ?? Promise.resolve({ data: entry.data!, expiresAt: entry.expiresAt });
    }),
  );
}

/** A badge is unknown during errors/loading, never assumed inactive or borrowed
 * from another profile. Revalidate only while the profile is mounted. */
export function usePublicPremiumBadge(userId: string | null) {
  const { user } = useAuth();
  const { premium } = useServices();
  const key = user && userId ? JSON.stringify([user.id, userId]) : null;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({
    key: null as string | null,
    status: 'loading' as 'loading' | 'ready' | 'error',
    premium: false,
    expiresAt: 0,
  });

  useEffect(() => {
    if (!key || !userId) return;
    let disposed = false;
    let request = 0;
    let timer: ReturnType<typeof setTimeout>;
    const load = async (force: boolean) => {
      const sequence = ++request;
      clearTimeout(timer);
      setState({ key, status: 'loading', premium: false, expiresAt: 0 });
      try {
        const next = await readBadge(premium, key, userId, force);
        if (disposed || sequence !== request) return;
        setState({ key, status: 'ready', premium: next.data.premium, expiresAt: next.expiresAt });
        if (document.visibilityState === 'visible')
          timer = setTimeout(() => void load(true), Math.max(0, next.expiresAt - Date.now()));
      } catch {
        if (!disposed && sequence === request)
          setState({ key, status: 'error', premium: false, expiresAt: 0 });
      }
    };
    void load(revision > 0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load(true);
      else clearTimeout(timer);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [key, userId, premium, revision]);

  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const matches = key !== null && key === state.key;
  return {
    premium: matches && state.status === 'ready' && state.expiresAt > Date.now() && state.premium,
    status: matches ? state.status : 'loading',
    reload,
  };
}

const NO_PREMIUM_USERS = new Set<string>();

/** Loaded members only: at most one request per 100 uncached users, sharing
 * the profile cache. Hidden panels have no badge requests or refresh timers. */
export function usePublicPremiumBadges(userIds: readonly string[], scope: string) {
  const { user } = useAuth();
  const { premium } = useServices();
  const idsKey = [...new Set(userIds.map((id) => id.toLowerCase()))].sort().join(',');
  const viewer = user?.id;
  const key = viewer && idsKey ? JSON.stringify([viewer, scope, idsKey]) : null;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({
    key: null as string | null,
    status: 'loading' as 'loading' | 'ready' | 'error',
    users: NO_PREMIUM_USERS,
    expiresAt: 0,
  });
  useEffect(() => {
    if (!key || !viewer || !idsKey) return;
    let disposed = false;
    let request = 0;
    let timer: ReturnType<typeof setTimeout>;
    const load = async (force: boolean) => {
      const sequence = ++request;
      clearTimeout(timer);
      setState({ key, status: 'loading', users: NO_PREMIUM_USERS, expiresAt: 0 });
      try {
        const rows = await readBadges(premium, viewer, idsKey.split(','), force);
        if (disposed || sequence !== request) return;
        const expiresAt = Math.min(...rows.map((row) => row.expiresAt));
        setState({
          key,
          status: 'ready',
          users: new Set(rows.filter((row) => row.data.premium).map((row) => row.data.userId)),
          expiresAt,
        });
        if (document.visibilityState === 'visible')
          timer = setTimeout(() => void load(true), Math.max(0, expiresAt - Date.now()));
      } catch {
        if (!disposed && sequence === request)
          setState({ key, status: 'error', users: NO_PREMIUM_USERS, expiresAt: 0 });
      }
    };
    void load(revision > 0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load(true);
      else clearTimeout(timer);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [key, viewer, idsKey, premium, revision]);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const matches = key !== null && key === state.key;
  return {
    premiumUserIds:
      matches && state.status === 'ready' && state.expiresAt > Date.now()
        ? state.users
        : NO_PREMIUM_USERS,
    status: matches ? state.status : 'loading',
    reload,
  };
}
