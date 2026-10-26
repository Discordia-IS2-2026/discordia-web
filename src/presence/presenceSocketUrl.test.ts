import { describe, expect, it } from 'vitest';

import { resolvePresenceSocketUrl } from './presenceSocketUrl';

describe('resolvePresenceSocketUrl', () => {
  it('desarrollo: undefined (mismo origen, lo resuelve el proxy de Vite)', () => {
    expect(resolvePresenceSocketUrl(true, 'http://localhost:3000')).toBeUndefined();
  });

  it('produccion: apunta directo al gateway', () => {
    expect(resolvePresenceSocketUrl(false, 'https://discordia-gateway.onrender.com')).toBe(
      'https://discordia-gateway.onrender.com',
    );
  });

  it('produccion: quita la barra final para no armar //presence-socket', () => {
    expect(resolvePresenceSocketUrl(false, 'https://gw.example.com/')).toBe('https://gw.example.com');
  });

  it('produccion sin VITE_API_URL: undefined', () => {
    expect(resolvePresenceSocketUrl(false, undefined)).toBeUndefined();
    expect(resolvePresenceSocketUrl(false, '')).toBeUndefined();
  });
});
