import { useEffect } from 'react';

import type { ReportNotification, ServerSummary } from '@discordia/core';

const AUTO_DISMISS_MS = 12000;

interface ReportToastProps {
  notification: ReportNotification;
  serverName: string;
  onOpen: (notification: ReportNotification) => void;
  onDismiss: (reportId: string) => void;
}

function ReportToast({ notification, serverName, onOpen, onDismiss }: ReportToastProps) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(notification.reportId), AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [notification.reportId, onDismiss]);

  return (
    <div className="mention-toast report-toast" role="alert">
      <button
        className="mention-toast-body"
        onClick={() => {
          onDismiss(notification.reportId);
          onOpen(notification);
        }}
        type="button"
      >
        <span className="mention-toast-title">Nuevo reporte</span>
        <span className="mention-toast-text">
          {notification.targetType === 'MESSAGE'
            ? 'Reportaron un mensaje'
            : 'Reportaron a un miembro'}{' '}
          en <strong>{serverName}</strong>. Toca para revisarlo.
        </span>
      </button>
      <button
        aria-label="Descartar aviso de reporte"
        className="mention-toast-close"
        onClick={() => onDismiss(notification.reportId)}
        type="button"
      >
        ×
      </button>
    </div>
  );
}

interface ReportToasterProps {
  notifications: ReportNotification[];
  servers: ServerSummary[];
  onOpen: (notification: ReportNotification) => void;
  onDismiss: (reportId: string) => void;
}

/** Avisos en vivo de `report.created`: solo les llegan a los moderadores conectados. */
export function ReportToaster({ notifications, servers, onOpen, onDismiss }: ReportToasterProps) {
  if (notifications.length === 0) return null;
  const serverName = (serverId: string) =>
    servers.find((server) => server.id === serverId)?.name ?? 'un servidor';

  return (
    <div aria-label="Avisos de reportes" className="mention-toaster report-toaster" role="region">
      {notifications.map((notification) => (
        <ReportToast
          key={notification.reportId}
          notification={notification}
          onDismiss={onDismiss}
          onOpen={onOpen}
          serverName={serverName(notification.serverId)}
        />
      ))}
    </div>
  );
}
