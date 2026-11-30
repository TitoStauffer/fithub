import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { ThemeChoice } from './ThemeChoice';
import {
    applyThemePreference,
    readThemePreference,
    THEME_STORAGE_KEY,
    type ThemeStorage,
} from './themePreference';

const html = document.documentElement;

afterEach(() => {
    window.localStorage.clear();
    html.removeAttribute('data-theme');
});

describe('escolha do tema da web (DEV-0220)', () => {
    it('o padrão é seguir o aparelho, sem marcar o <html>', () => {
        render(<ThemeChoice />);

        expect(screen.getByRole('combobox', { name: 'Tema' })).toHaveValue('system');
        expect(screen.getByRole('option', { name: 'De acordo com o aparelho' })).toBeInTheDocument();
        expect(html).not.toHaveAttribute('data-theme');
    });

    it('escolher "Escuro" e depois "Claro" marca o <html> na hora e guarda a escolha no navegador', async () => {
        const user = userEvent.setup();
        render(<ThemeChoice />);

        await user.selectOptions(screen.getByRole('combobox', { name: 'Tema' }), 'Escuro');
        expect(html).toHaveAttribute('data-theme', 'dark');
        expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

        await user.selectOptions(screen.getByRole('combobox', { name: 'Tema' }), 'Claro');
        expect(html).toHaveAttribute('data-theme', 'light');
        expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    });

    it('voltar para "de acordo com o aparelho" tira a marca, para o tema seguir o sistema e trocar junto com ele', async () => {
        const user = userEvent.setup();
        window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
        applyThemePreference(readThemePreference());
        render(<ThemeChoice />);

        await user.selectOptions(screen.getByRole('combobox', { name: 'Tema' }), 'De acordo com o aparelho');
        expect(html).not.toHaveAttribute('data-theme');
        expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    });

    it('ao reabrir, a escolha guardada vale desde a primeira tela e aparece no menu', () => {
        window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');

        applyThemePreference(readThemePreference());
        render(<ThemeChoice />);

        expect(html).toHaveAttribute('data-theme', 'dark');
        expect(screen.getByRole('combobox', { name: 'Tema' })).toHaveValue('dark');
    });

    it('valor desconhecido ou armazenamento bloqueado seguem o aparelho', () => {
        window.localStorage.setItem(THEME_STORAGE_KEY, 'azul');
        expect(readThemePreference()).toBe('system');

        const blocked: ThemeStorage = {
            getItem: () => {
                throw new Error('bloqueado');
            },
            setItem: () => {
                throw new Error('bloqueado');
            },
        };
        expect(readThemePreference(blocked)).toBe('system');
    });
});
