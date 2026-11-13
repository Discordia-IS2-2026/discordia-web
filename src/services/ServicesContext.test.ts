import { afterEach, describe, expect, it, vi } from 'vitest';

describe('Premium service selection', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  it('uses API by default', async () => {
    vi.stubEnv('VITE_PREMIUM_SOURCE', '');
    vi.resetModules();
    const { apiServices } = await import('./ServicesContext');
    const { apiPremiumService } = await import('./api/premium');
    expect(apiServices.premium).toBe(apiPremiumService);
  });
  it('requires an explicit dev option for a mock and never uses it in production', async () => {
    vi.stubEnv('VITE_PREMIUM_SOURCE', 'mock');
    vi.stubEnv('DEV', true);
    vi.resetModules();
    const dev = await import('./ServicesContext');
    expect(dev.apiServices.premium).not.toBe((await import('./api/premium')).apiPremiumService);
    vi.stubEnv('DEV', false);
    vi.resetModules();
    expect((await import('./ServicesContext')).apiServices.premium).toBe(
      (await import('./api/premium')).apiPremiumService,
    );
  });
});
