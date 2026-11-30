import type { ThemePreference } from '@fithub/design-tokens';
import { useState } from 'react';

import { Label, Select } from '@/components/ui/field';

import { applyThemePreference, readThemePreference, saveThemePreference } from './themePreference';

/** As opções do tema, na ordem do menu (DEV-0220): o padrão primeiro. */
const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: 'De acordo com o aparelho' },
    { value: 'light', label: 'Claro' },
    { value: 'dark', label: 'Escuro' },
];

/**
 * A escolha do tema da web no menu lateral (DEV-0220, decisão do Tito na DEV-0203): claro, escuro ou de acordo com o
 * aparelho, o padrão. A escolha vale na hora e fica guardada no navegador.
 */
export function ThemeChoice() {
    const [preference, setPreference] = useState<ThemePreference>(() => readThemePreference());

    function choose(next: ThemePreference) {
        setPreference(next);
        applyThemePreference(next);
        saveThemePreference(next);
    }

    return (
        <div className="space-y-1">
            <Label htmlFor="theme-choice">Tema</Label>
            <Select
                id="theme-choice"
                value={preference}
                onChange={(event) => choose(event.target.value as ThemePreference)}
            >
                {THEME_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </Select>
        </div>
    );
}
