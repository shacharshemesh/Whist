import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['{shared,server}/tests/**/*.test.ts'], testTimeout: 60_000 } });
