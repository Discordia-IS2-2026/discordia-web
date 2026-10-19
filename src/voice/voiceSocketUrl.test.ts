import { describe, expect, it } from 'vitest';

import { resolveVoiceSocketUrl } from './voiceSocketUrl';

describe('resolveVoiceSocketUrl', () => {
  it('desarrollo: undefined (mismo origen, lo resuelve el proxy de Vite)', () => {
    expect(resolveVoiceSocketUrl(true, 'http://localhost:3000')).toBeUndefined();
  });

  it('produccion: apunta directo al gateway (no al dominio del sitio estatico)', () => {
    expect(resolveVoiceSocketUrl(false, 'https://discordia-gateway.onrender.com')).toBe(
      'https://discordia-gateway.onrender.com',
    );
  });

  it('produccion: quita la barra final para no armar //voice-socket', () => {
    expect(resolveVoiceSocketUrl(false, 'https://gw.example.com/')).toBe('https://gw.example.com');
  });

  it('produccion sin VITE_API_URL: undefined (y el cliente avisa por su cuenta que falta configurar)', () => {
    expect(resolveVoiceSocketUrl(false, undefined)).toBeUndefined();
    expect(resolveVoiceSocketUrl(false, '')).toBeUndefined();
  });
});
