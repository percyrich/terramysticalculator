import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'tmcalc',
    compatibilityDate: '2026-12-25',
    domains: ['tmcalc.yourstuff.app'],
    assets: {
      notFoundHandling: 'single-page-application',
    },
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
});
