import type { ThemePreference } from '@fithub/design-tokens';

/** Onde a escolha do tema fica guardada no navegador (DEV-0220). Não é dado pessoal: só `light`, `dark` ou `system`. */
export const THEME_STORAGE_KEY = 'fithub.theme';

const PREFERENCES: readonly ThemePreference[] = ['light', 'dark', 'system'];

/** O armazenamento do navegador, injetável nos testes. */
export type ThemeStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** A escolha guardada; sem escolha, valor desconhecido ou armazenamento bloqueado, segue o aparelho (o padrão). */
export function readThemePreference(storage: ThemeStorage | undefined = browserStorage()): ThemePreference {
    try {
        const saved = storage?.getItem(THEME_STORAGE_KEY);
        return PREFERENCES.includes(saved as ThemePreference) ? (saved as ThemePreference) : 'system';
    } catch {
        return 'system';
    }
}

/** Guarda a escolha; se o navegador bloquear o armazenamento, ela vale só até fechar a aba. */
export function saveThemePreference(
    preference: ThemePreference,
    storage: ThemeStorage | undefined = browserStorage(),
): void {
    try {
        storage?.setItem(THEME_STORAGE_KEY, preference);
    } catch {
        // Armazenamento bloqueado (aba anônima, cookies desligados): a escolha continua aplicada nesta aba.
    }
}

/**
 * Aplica a escolha no <html>: "Claro" e "Escuro" marcam o data-theme, e "de acordo com o aparelho" tira a marca, para o
 * bloco do prefers-color-scheme do index.css seguir o sistema e trocar junto com ele.
 */
export function applyThemePreference(
    preference: ThemePreference,
    root: HTMLElement = document.documentElement,
): void {
    if (preference === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', preference);
}

function browserStorage(): ThemeStorage | undefined {
    try {
        return window.localStorage;
    } catch {
        return undefined;
    }
}
