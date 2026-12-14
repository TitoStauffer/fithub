// ESLint da landing (DEV-0355): as mesmas regras recomendadas de JS e TypeScript (com tipos) da web. Sem hooks nem
// Fast Refresh, porque a landing não roda React no navegador. A formatação fica com o Prettier ("pnpm lint").
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
    { ignores: ['dist', '.ssr', 'reports', 'coverage'] },
    {
        files: ['**/*.{ts,tsx,js}'],
        extends: [js.configs.recommended, ...tseslint.configs.recommendedTypeChecked],
        languageOptions: {
            globals: { ...globals.browser, ...globals.node },
            parserOptions: {
                // O próprio eslint.config.js fica fora do tsconfig (não é código da página).
                projectService: { allowDefaultProject: ['eslint.config.js'] },
                tsconfigRootDir: import.meta.dirname,
            },
        },
    },
);
