import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { ApiError, directMessagesApi, getUserErrorMessage, useAuth } from '@discordia/core';
import type { DirectMessagesRealtime } from '@discordia/core';

import { Button } from '../../ui/Button';
import { Spinner } from '../../ui/Spinner';
import { DMConversation } from './DMConversation';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface DMChatProps {
  conversationId?: string;
  recipientId?: string;
  onCreated: () => void;
  realtime: DirectMessagesRealtime;
  knownConversationId?: string;
  onOpenList: () => void;
}

/**
 * Resuelve qué conversación abrir: por id (validando que seas participante) o
 * por destinatario, retomando la que ya exista aunque esté en otra página de
 * la bandeja. Una conversación nueva no se crea hasta el primer envío.
 */
export function DMChat({
  conversationId,
  recipientId,
  onCreated,
  realtime,
  knownConversationId,
  onOpenList,
}: DMChatProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [peer, setPeer] = useState<string | null>(null);
  const [existingId, setExistingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setPeer(null);
    setError(null);
    setExistingId(null);
    void (async () => {
      if (!user || !UUID.test(conversationId ?? recipientId ?? ''))
        throw new Error('La conversación no es válida.');
      if (conversationId) {
        const conversation = await directMessagesApi.getConversation(
          conversationId,
          controller.signal,
        );
        if (!conversation.participantIds.includes(user.id))
          throw new Error('No tenés acceso a esta conversación.');
        if (!controller.signal.aborted)
          setPeer(conversation.participantIds.find((id) => id !== user.id)!);
      } else if (recipientId) {
        if (recipientId.toLowerCase() === user.id.toLowerCase())
          throw new Error('Elegí otro usuario para iniciar una conversación.');
        let cursor: string | undefined;
        const seen = new Set<string>();
        do {
          const page = await directMessagesApi.list(cursor, controller.signal);
          if (controller.signal.aborted) return;
          const existing = page.items.find((item) => item.participantIds.includes(recipientId));
          if (existing) {
            setExistingId(existing.conversationId);
            return;
          }
          cursor = page.nextCursor ?? undefined;
          if (cursor && seen.has(cursor))
            throw new Error('No se pudieron cargar las conversaciones.');
          if (cursor) seen.add(cursor);
        } while (cursor);
        if (!controller.signal.aborted) setPeer(recipientId.toLowerCase());
      }
    })().catch((loadError: unknown) => {
      if (!controller.signal.aborted)
        setError(
          loadError instanceof Error && !(loadError instanceof ApiError)
            ? loadError.message
            : getUserErrorMessage(loadError, 'No se pudo abrir esta conversación.'),
        );
    });
    return () => controller.abort();
  }, [conversationId, recipientId, user, reloadKey]);

  const created = useCallback(
    (id: string) => {
      onCreated();
      navigate(`/messages/${id}`, { replace: true });
    },
    [onCreated, navigate],
  );

  if (recipientId && knownConversationId)
    return <Navigate replace to={`/messages/${knownConversationId}`} />;
  if (existingId) return <Navigate replace to={`/messages/${existingId}`} />;
  if (error)
    return (
      <section
        className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center"
        role="alert"
      >
        <h2 className="font-bold">No se pudo abrir el chat</h2>
        <p className="text-sm text-fg-subtle">{error}</p>
        <Button onClick={() => setReloadKey((key) => key + 1)} size="sm" variant="secondary">
          Reintentar
        </Button>
      </section>
    );
  if (!peer)
    return (
      <section
        className="flex flex-1 items-center justify-center gap-2 text-sm text-fg-subtle"
        role="status"
      >
        <Spinner /> Abriendo conversación…
      </section>
    );
  return (
    <DMConversation
      conversationId={conversationId}
      onCreated={created}
      onOpenList={onOpenList}
      realtime={realtime}
      recipientId={peer}
    />
  );
}
