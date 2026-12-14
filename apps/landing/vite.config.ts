/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// Vite e Vitest da landing (DEV-0355). O build não gera JavaScript para o navegador: o `vite build --ssr`
// compila o src/render.tsx, e o scripts/prerender.mjs grava o HTML estático de cada página no dist.
export default defineConfig({
    build: {
        // A fonte importada com ?url sai como arquivo também no build de SSR, e nunca embutida no HTML.
        ssrEmitAssets: true,
        assetsInlineLimit: 0,
    },
    test: {
        environment: 'jsdom',
        setupFiles: ['./src/test/setup.ts'],
        // O JUnit alimenta a guarda de teste pulado do CI (tools/repo-checks/check-skipped-tests.mjs).
        reporters: ['default', ['junit', { outputFile: 'reports/junit.xml' }]],
    },
});
