import { useEffect, useRef } from 'react';
import { Client } from '@stomp/stompjs';
import { useAuth } from '../auth/useAuth';
import { apiClient, ApiError } from '../api/client';
import { getDiscordiaConfig } from '../config';

interface Subscription {
  login: string;
  passcode: string;
  queue: string;
  destination: string;
  host: string;
  expiresAt: number;
}

/** Each client owns a temporary queue bound to exactly its selected server. */
export function useServerOrderRealtime(
  serverId: string | undefined,
  onRefresh: () => void,
  enabled = true,
) {
  const { user, accessToken } = useAuth();
  const callback = useRef(onRefresh);
  callback.current = onRefresh;
  const userId = user?.id;
  useEffect(() => {
    if (!serverId || !userId || !accessToken || !enabled) return;
    const config = getDiscordiaConfig();
    const apiUrl = /^https?:/.test(config.apiUrl)
      ? config.apiUrl
      : (globalThis.location?.origin ?? 'http://localhost');
    const endpoint = new URL(apiUrl);
    endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
    endpoint.port = '15674';
    endpoint.pathname = '/ws';
    let disposed = false;
    let subscription: Subscription | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    const pending = new AbortController();
    const client = new Client({
      brokerURL: config.rabbitmqWsUrl ?? endpoint.toString(),
      ...config.rabbitmqOptions,
      reconnectDelay: 2000,
      connectionTimeout: 10_000,
      heartbeatIncoming: 10_000,
      heartbeatOutgoing: 10_000,
      discardWebsocketOnCommFailure: true,
      beforeConnect: async () => {
        try {
          subscription = await apiClient.get<Subscription>(
            `/servers/${encodeURIComponent(serverId)}/realtime`,
            {
              headers: { Authorization: `Bearer ${accessToken}` },
              signal: pending.signal,
            },
          );
          if (disposed) return;
          client.connectHeaders = {
            login: subscription.login,
            passcode: subscription.passcode,
            host: subscription.host,
          };
          clearTimeout(expiryTimer);
          // Reauthenticate at token expiry; this does not poll the channel list.
          expiryTimer = setTimeout(
            () => client.forceDisconnect(),
            Math.max(1000, subscription.expiresAt * 1000 - Date.now()),
          );
        } catch (error) {
          await client.deactivate({ force: true });
          if (disposed) return;
          if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
            callback.current();
            return;
          }
          retryTimer = setTimeout(() => client.activate(), 2000);
        }
      },
      onConnect: () => {
        if (disposed || !subscription) return;
        client.watchForReceipt('order-ready', () => {
          if (!disposed) callback.current();
        });
        client.subscribe(
          subscription.destination,
          (message) => {
            try {
              const event: unknown = JSON.parse(message.body);
              if (
                !disposed &&
                event &&
                typeof event === 'object' &&
                'serverId' in event &&
                event.serverId === serverId &&
                'type' in event &&
                event.type === 'server.order.updated'
              )
                callback.current();
            } catch {
              /* Ignore malformed notifications; state always comes from REST. */
            }
          },
          {
            id: 'server-order',
            ack: 'auto',
            'x-queue-name': subscription.queue,
            durable: 'false',
            exclusive: 'true',
            'auto-delete': 'true',
            'x-max-length': '1',
            'x-message-ttl': '30000',
            receipt: 'order-ready',
          },
        );
      },
    });
    const connectTimer = setTimeout(() => client.activate(), 0);
    return () => {
      disposed = true;
      pending.abort();
      clearTimeout(connectTimer);
      clearTimeout(retryTimer);
      clearTimeout(expiryTimer);
      void client.deactivate({ force: true });
    };
  }, [serverId, userId, accessToken, enabled]);
}
