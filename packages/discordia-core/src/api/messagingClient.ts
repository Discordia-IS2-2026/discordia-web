import { getDiscordiaConfig } from '../config';

import { ApiError } from './client';

import type { ApiErrorBody } from '../types/api';

const baseUrl = (): string => getDiscordiaConfig().messagingUrl.replace(/\/$/, '');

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

  const response = await fetch(`${baseUrl()}${path}`, {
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
      errorBody?.detail ?? errorBody?.message ?? `La solicitud falló con el estado ${response.status}`;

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
 * undefined -> mismo origen (proxy de Vite en dev de la web);
 * la mobile configura la URL directa del servicio.
 */
export const getMessagingSocketUrl = (): string | undefined =>
  getDiscordiaConfig().messagingSocketUrl;

/** Base del socket de notificaciones: la propia, o la misma que la de mensajería. */
export const getNotificationsSocketUrl = (): string | undefined => {
  const config = getDiscordiaConfig();
  return config.notificationsSocketUrl ?? config.messagingSocketUrl;
};
