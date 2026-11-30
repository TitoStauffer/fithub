import { paletteFor, type ColorRoles, type ThemePreference } from '@fithub/design-tokens';
import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

/** Onde a escolha do tema fica guardada no aparelho. Não é segredo, mas o cofre já é dependência do app. */
const STORAGE_KEY = 'fithub.theme';

/** Guarda e lê a escolha do tema; injetável nos testes. */
export interface ThemeStore {
    read(): Promise<string | null>;
    write(value: ThemePreference): Promise<void>;
}

// Funções assíncronas: se o cofre faltar (Jest, aparelho sem suporte), a falha vira promessa recusada, e o tema segue o
// aparelho.
export const secureThemeStore: ThemeStore = {
    read: async () => SecureStore.getItemAsync(STORAGE_KEY),
    write: async (value) => SecureStore.setItemAsync(STORAGE_KEY, value),
};

const PREFERENCES: readonly ThemePreference[] = ['light', 'dark', 'system'];

interface ThemeState {
    scheme: 'light' | 'dark';
    colors: ColorRoles;
    preference: ThemePreference;
    setPreference: (preference: ThemePreference) => void;
}

const lightState: ThemeState = {
    scheme: 'light',
    colors: paletteFor('light'),
    preference: 'system',
    setPreference: () => undefined,
};

const ThemeContext = createContext<ThemeState>(lightState);

/**
 * Tema do app (DEV-0219): a escolha da pessoa (claro, escuro ou de acordo com o aparelho, o padrão), guardada no
 * aparelho, e a paleta do esquema em uso. De acordo com o aparelho, o app troca junto com o sistema. Fora do provedor
 * (os testes de cada tela), vale o claro.
 */
export function ThemeProvider({
    children,
    store = secureThemeStore,
}: {
    children: ReactNode;
    store?: ThemeStore;
}) {
    const system = useColorScheme();
    const [preference, setPreferenceState] = useState<ThemePreference>('system');
    // A escolha feita na tela vence a leitura do aparelho que ainda não terminou (Code Review do PR #442).
    const chosen = useRef(false);

    useEffect(() => {
        let active = true;
        store.read().then(
            (saved) => {
                if (active && !chosen.current && PREFERENCES.includes(saved as ThemePreference)) {
                    setPreferenceState(saved as ThemePreference);
                }
            },
            // Sem conseguir ler, segue o aparelho.
            () => undefined,
        );
        return () => {
            active = false;
        };
    }, [store]);

    const scheme: 'light' | 'dark' =
        preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
    const value = useMemo<ThemeState>(
        () => ({
            scheme,
            colors: paletteFor(scheme),
            preference,
            setPreference: (next) => {
                chosen.current = true;
                setPreferenceState(next);
                void store.write(next).catch(() => undefined);
            },
        }),
        [scheme, preference, store],
    );
    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** O estilo da barra de status no esquema em uso (DEV-0219): texto escuro no claro e claro no escuro. */
export function statusBarStyleFor(scheme: 'light' | 'dark'): 'light' | 'dark' {
    return scheme === 'dark' ? 'light' : 'dark';
}

/** O tema em uso: o esquema, a paleta e a escolha da pessoa. */
export function useTheme(): ThemeState {
    return useContext(ThemeContext);
}

/** A paleta do tema em uso. */
export function useColors(): ColorRoles {
    return useContext(ThemeContext).colors;
}

/** Estilos montados com a paleta do tema em uso, refeitos só quando o tema troca. */
export function useStyles<T>(make: (colors: ColorRoles) => T): T {
    const colors = useColors();
    return useMemo(() => make(colors), [make, colors]);
}
