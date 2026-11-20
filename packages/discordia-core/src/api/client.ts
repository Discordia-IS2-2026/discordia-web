import { getDiscordiaConfig } from '../config';
import { getStoredSession, storeSession } from '../auth/authStorage';
import type { ApiErrorBody } from '../types/api';
import type { AuthSession } from '../types/auth';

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

const PROBLEM_TYPE_PREFIX = 'https://api.discordia.com/problems/';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: ApiErrorBody | null,
    /** Segundos del header Retry-After (429), o null si no vino. */
    public readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Slug del `type` problem+json (ej: "invalid-mfa-code"), o null si no tiene. */
  get problemType(): string | null {
    const type = this.body?.type;
    if (typeof type !== 'string' || !type.startsWith(PROBLEM_TYPE_PREFIX)) {
      return null;
    }
    return type.slice(PROBLEM_TYPE_PREFIX.length) || null;
  }
}

// Retry-After puede venir en segundos o como fecha HTTP.
function parseRetryAfter(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) {
    return null;
  }
  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

let refreshInFlight: Promise<string | null> | null = null;

async function requestNewAccessToken(): Promise<string | null> {
  const session = getStoredSession();

  if (!session) {
    return null;
  }

  try {
    const response = await fetch(`${resolveBaseUrl('/auth/refresh')}/auth/refresh`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    });

    if (!response.ok) {
      return null;
    }

    const renewed = (await response.json()) as Pick<
      AuthSession,
      'access_token' | 'refresh_token' | 'expires_in'
    >;
    storeSession({ ...session, ...renewed });

    return renewed.access_token;
  } catch {
    return null;
  }
}

// Un solo refresh a la vez: si varias llamadas reciben 401 juntas, comparten el resultado.
// Lo usan también los sockets (realtime/socketToken.ts) cuando el gateway rechaza el upgrade.
export function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = requestNewAccessToken().finally(() => {
      refreshInFlight = null;
    });
  }

  return refreshInFlight;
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

async function request<T>(
  path: string,
  options: RequestOptions = {},
  hasRetried = false,
): Promise<T> {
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
    const nestedError = errorBody?.error;
    const nestedMessage =
      nestedError &&
      typeof nestedError === 'object' &&
      'message' in nestedError &&
      typeof nestedError.message === 'string'
        ? nestedError.message
        : undefined;
    const message =
      errorBody?.detail ??
      errorBody?.message ??
      nestedMessage ??
      `La solicitud falló con el estado ${response.status}`;

    // Un 401 en un request que llevaba Authorization significa que el access token ya no sirve
    // diferente de un 401 de /auth/login por credenciales incorrectas, que no
    // lleva ese header. Primero intentamos renovarlo con el refresh token, si
    // tampoco sirve, cerramos la sesion local.
    if (response.status === 401 && headers.has('Authorization')) {
      if (!hasRetried) {
        const newAccessToken = await refreshAccessToken();

        if (newAccessToken) {
          const retryHeaders = new Headers(customHeaders);
          retryHeaders.set('Authorization', `Bearer ${newAccessToken}`);

          return request<T>(path, { ...options, headers: retryHeaders }, true);
        }
      }

      unauthorizedHandler?.();
    }

    throw new ApiError(
      message,
      response.status,
      errorBody,
      parseRetryAfter(response.headers.get('Retry-After')),
    );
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
