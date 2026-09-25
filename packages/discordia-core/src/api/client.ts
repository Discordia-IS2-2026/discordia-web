import { getDiscordiaConfig } from '../config';

import type { ApiErrorBody } from '../types/api';

function resolveBaseUrl(path: string): string {
  const config = getDiscordiaConfig();
  for (const route of config.apiRoutes ?? []) {
    if (path.startsWith(route.prefix)) {
      return route.baseUrl.replace(/\/$/, '');
    }
  }
  return config.apiUrl.replace(/\/$/, '');
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: ApiErrorBody | null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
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

  const response = await fetch(`${resolveBaseUrl(path)}${path}`, {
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

    // Authorization significa que el access token ya no es valido 
    // (expiro, o se revoco por un reset de contraseña) 
    // distinto de un 401 de /auth/login por credenciales
    // incorrectas, que no lleva ese header.
    if (response.status === 401 && headers.has('Authorization')) {
      unauthorizedHandler?.();
    }

    throw new ApiError(message, response.status, errorBody);
  }

  return responseBody as T;
}

export const apiClient = {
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
