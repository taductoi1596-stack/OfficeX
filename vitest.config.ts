import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      jszip: path.resolve(__dirname, 'node_modules/.pnpm/jszip@3.10.2/node_modules/jszip'),
      '@xmldom/xmldom': path.resolve(__dirname, 'node_modules/@xmldom/xmldom'),
    },
  },
  test: {
    exclude: ['**/node_modules/**', '**/dist/**', 'docs/**', 'apps/backend/**'],
  },
});
