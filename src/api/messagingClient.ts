import { ApiError } from './client';
import type { ApiErrorBody } from '../types/api';

const configuredMessagingBaseUrl = import.meta.env.VITE_MESSAGING_URL;

if (!configuredMessagingBaseUrl) {
  throw new Error(
    'VITE_MESSAGING_URL is not configured. Copy .env.example to .env and restart the Vite server.',
  );
}

// En desarrollo las llamadas pasan por el proxy de Vite (/messaging -> :4030).
const baseUrl = import.meta.env.DEV ? '/messaging' : configuredMessagingBaseUrl.replace(/\/$/, '');

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

async function parseResponse(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined;
  }

  const contentType = response.headers.get('content-type');

  if (contentType?.includes('json')) {
    return response.json();
  }

  return response.text();
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers: customHeaders, ...requestInit } = options;
  const headers = new Headers(customHeaders);

  headers.set('Accept', 'application/json');

  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${baseUrl}${path}`, {
    ...requestInit,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const responseBody = await parseResponse(response);

  if (!response.ok) {
    const errorBody =
      responseBody !== null && typeof responseBody === 'object'
        ? (responseBody as ApiErrorBody)
        : null;
    const message =
      errorBody?.detail ?? errorBody?.message ?? `Request failed with status ${response.status}`;

    throw new ApiError(message, response.status, errorBody);
  }

  return responseBody as T;
}

export const messagingClient = {
  get: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'DELETE' }),
};

/**
 * URL para conectar el cliente de Socket.IO.
 * a través del Gateway:
 * en desarrollo, el proxy de Vite reenvía /socket.io al Gateway, que a
 * su vez lo reenvía a discordia-messaging -- en producción, apuntamos
 * directo a la URL pública del Gateway, por el mismo motivo.
 */
export const getMessagingSocketUrl = (): string | undefined =>
  import.meta.env.DEV ? undefined : import.meta.env.VITE_API_URL?.replace(/\/$/, '');
