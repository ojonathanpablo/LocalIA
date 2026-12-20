import { defineConfig } from 'vitest/config';

export default defineConfig(({ command }) => ({
  // No GitHub Pages o projeto fica em https://<usuario>.github.io/LocalIA/.
  // O servidor local continua sendo servido na raiz.
  base: command === 'build' ? '/LocalIA/' : '/',
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  test: {
    environment: 'node',
    pool: 'threads',
    include: ['tests/**/*.test.js'],
  },
}));
