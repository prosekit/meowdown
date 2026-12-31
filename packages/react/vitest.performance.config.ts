import { defineProject } from 'vitest/config'

import browserConfig from './vitest.browser.config.ts'

export default defineProject({
  ...browserConfig,
  test: {
    ...browserConfig.test,
    include: ['src/**/*.performance.tsx'],
    retry: 0,
    testTimeout: 120_000,
  },
})
