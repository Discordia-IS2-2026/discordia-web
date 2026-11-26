import type { ReactNode } from 'react';

import { Button } from '../../ui/Button';
import { Spinner } from '../../ui/Spinner';

interface AdminSectionHeaderProps {
  id?: string;
  title: string;
  description: ReactNode;
  action?: ReactNode;
}

export function AdminSectionHeader({ id, title, description, action }: AdminSectionHeaderProps) {
  return (
    <div className="mb-6 flex items-center justify-between gap-4">
      <div>
        <h2 className="text-2xl font-extrabold" id={id}>
          {title}
        </h2>
        <p className="mt-1 text-sm text-fg-subtle">{description}</p>
      </div>
      {action}
    </div>
  );
}

interface ListStatusProps {
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  loadingLabel: string;
}

/** Carga inicial o error de un listado, con reintento. */
export function ListStatus({ isLoading, error, onRetry, loadingLabel }: ListStatusProps) {
  if (isLoading) {
    return (
      <p className="flex items-center gap-2 py-8 text-sm text-fg-subtle" role="status">
        <Spinner /> {loadingLabel}
      </p>
    );
  }
  if (!error) return null;
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger-400/20 bg-danger-500/5 p-4 text-sm text-danger-300"
      role="alert"
    >
      <span>{error}</span>
      <Button onClick={onRetry} size="sm" variant="secondary">
        Reintentar
      </Button>
    </div>
  );
}

interface LoadMoreProps {
  hasMore: boolean;
  isLoading: boolean;
  onLoadMore: () => void;
}

export function LoadMore({ hasMore, isLoading, onLoadMore }: LoadMoreProps) {
  if (!hasMore) return null;
  return (
    <div className="mt-4 flex justify-center">
      <Button loading={isLoading} onClick={onLoadMore} size="sm" variant="secondary">
        {isLoading ? 'Cargando...' : 'Cargar más'}
      </Button>
    </div>
  );
}
