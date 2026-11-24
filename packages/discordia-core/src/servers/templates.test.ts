import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { serversApi } from '../api/servers';
import type { ServerTemplate } from '../types/server';
import {
  FALLBACK_SERVER_TEMPLATES,
  clearServerTemplatesCache,
  findServerTemplate,
  hasTemplateStructure,
  suggestedServerName,
  useServerTemplates,
} from './templates';

const study: ServerTemplate = {
  id: 'study',
  title: 'Grupo de estudio',
  emoji: '🍎',
  description: 'Desde el backend',
  uncategorized: [],
  categories: [{ name: 'Información', channels: [{ name: 'reglas', type: 'TEXT' }] }],
};

afterEach(() => {
  clearServerTemplatesCache();
  vi.restoreAllMocks();
});

describe('server templates', () => {
  it('the fallback has custom first and the four presets, without structure', () => {
    expect(FALLBACK_SERVER_TEMPLATES.map((template) => template.id)).toEqual([
      'custom',
      'gaming',
      'friends',
      'study',
      'school',
    ]);
    expect(FALLBACK_SERVER_TEMPLATES.some(hasTemplateStructure)).toBe(false);
    expect(hasTemplateStructure(study)).toBe(true);
  });

  it('finds a template by id and falls back to the local catalog', () => {
    expect(findServerTemplate([study], 'study')).toBe(study);
    expect(findServerTemplate([study], 'school').title).toBe('Club escolar');
  });

  it('suggests a name from the user and the audience', () => {
    expect(suggestedServerName('Ana', 'friends')).toBe('Servidor de Ana');
    expect(suggestedServerName('Ana', null)).toBe('Servidor de Ana');
    expect(suggestedServerName(' Ana ', 'community')).toBe('Comunidad de Ana');
    expect(suggestedServerName('', 'friends')).toBe('');
    expect(suggestedServerName(undefined, 'friends')).toBe('');
    expect(suggestedServerName('a'.repeat(120), 'friends')).toHaveLength(100);
  });
});

describe('useServerTemplates', () => {
  it('shows the fallback while loading and then the backend catalog', async () => {
    vi.spyOn(serversApi, 'listTemplates').mockResolvedValue([study]);
    const { result } = renderHook(() => useServerTemplates());
    expect(result.current.templates).toBe(FALLBACK_SERVER_TEMPLATES);
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.templates).toEqual([study]));
    expect(result.current).toMatchObject({ isLoading: false, isFallback: false });
  });

  it('asks the backend once and reuses the catalog in later mounts', async () => {
    const list = vi.spyOn(serversApi, 'listTemplates').mockResolvedValue([study]);
    const first = renderHook(() => useServerTemplates());
    const second = renderHook(() => useServerTemplates());
    await waitFor(() => expect(first.result.current.templates).toEqual([study]));
    await waitFor(() => expect(second.result.current.templates).toEqual([study]));
    const third = renderHook(() => useServerTemplates());
    expect(third.result.current.templates).toEqual([study]);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('keeps the fallback when the request fails and retries on the next mount', async () => {
    const list = vi
      .spyOn(serversApi, 'listTemplates')
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce([study]);
    const failed = renderHook(() => useServerTemplates());
    await waitFor(() => expect(failed.result.current.isFallback).toBe(true));
    expect(failed.result.current.templates).toBe(FALLBACK_SERVER_TEMPLATES);
    expect(failed.result.current.isLoading).toBe(false);

    const retry = renderHook(() => useServerTemplates());
    await waitFor(() => expect(retry.result.current.templates).toEqual([study]));
    expect(list).toHaveBeenCalledTimes(2);
  });
});
