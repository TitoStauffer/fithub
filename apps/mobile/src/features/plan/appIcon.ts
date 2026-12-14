import { Platform } from 'react-native';

/**
 * Os ícones do app (DEV-0349, decisão do Tito em 13/12/2026): a principal é a de todo mundo; a escura e a mono são o
 * ícone alternativo de quem tem o Plus. Os arquivos estão no `app.json`, no plugin do `expo-alternate-app-icons`
 * (ADR-020).
 */
export type AppIcon = 'main' | 'dark' | 'mono';

/** As opções, na ordem do Perfil. */
export const APP_ICON_OPTIONS: { value: AppIcon; label: string }[] = [
    { value: 'main', label: 'Principal' },
    { value: 'dark', label: 'Escuro' },
    { value: 'mono', label: 'Preto e branco' },
];

/**
 * A única porta do app para o módulo nativo do ícone: a tela fala com esta interface, e o teste a simula (como a
 * `HealthPlatform`).
 */
export interface AppIconPlatform {
    /**
     * O ícone em uso, ou `undefined` quando o aparelho não troca ícone: web, Expo Go, Jest, build sem o módulo nativo ou
     * iPhone sem suporte. Nunca rejeita.
     */
    current(): Promise<AppIcon | undefined>;
    /** Troca o ícone e devolve o que ficou em uso, lido de novo do sistema. Nunca rejeita: na falha, fica o de antes. */
    change(icon: AppIcon): Promise<AppIcon | undefined>;
    /** O que o sistema faz na troca e a pessoa precisa saber, mostrado junto da escolha. */
    readonly notice?: string;
}

/** O nome de cada ícone no plugin do `app.json`; a principal é o ícone padrão, que o módulo chama de `null`. */
export const NATIVE_NAMES: Record<AppIcon, string | null> = { main: null, dark: 'Dark', mono: 'Mono' };

function fromNative(name: string | null): AppIcon {
    if (name === NATIVE_NAMES.dark) return 'dark';
    if (name === NATIVE_NAMES.mono) return 'mono';
    return 'main';
}

type NativeModule = Pick<
    typeof import('expo-alternate-app-icons'),
    'supportsAlternateIcons' | 'getAppIconName' | 'setAlternateAppIcon'
>;

// O módulo nativo é carregado só na hora do uso, por `require`: no Expo Go, no Jest e num build anterior a este ele não
// existe, o `requireNativeModule` dele lança, e a escolha some do Perfil em vez de quebrar o app.
function loadNativeModule(): NativeModule | undefined {
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- carregado só no uso (comentário acima)
        const module = require('expo-alternate-app-icons') as NativeModule;
        return module.supportsAlternateIcons ? module : undefined;
    } catch {
        return undefined;
    }
}

const unavailablePlatform: AppIconPlatform = {
    current: async () => undefined,
    change: async () => undefined,
};

/**
 * No Android, a troca liga outro `activity-alias` do app: alguns aparelhos fecham o app na hora, e o atalho da tela
 * inicial pode sumir até ser adicionado de novo pela lista de apps (ADR-020).
 */
export const ANDROID_NOTICE =
    'No Android, o app pode fechar na troca, e o atalho da tela inicial pode precisar ser adicionado de novo.';

/** O ícone pelo módulo nativo, só no iPhone e no Android. */
export function nativeAppIconPlatform(os: string = Platform.OS): AppIconPlatform {
    if (os !== 'ios' && os !== 'android') return unavailablePlatform;
    const current = async (): Promise<AppIcon | undefined> => {
        const module = loadNativeModule();
        if (!module) return undefined;
        try {
            return fromNative(module.getAppIconName());
        } catch {
            return undefined;
        }
    };
    return {
        current,
        change: async (icon) => {
            const module = loadNativeModule();
            if (!module) return undefined;
            try {
                await module.setAlternateAppIcon(NATIVE_NAMES[icon]);
            } catch {
                // O iPhone recusa a troca com o app em segundo plano; o Android não rejeita (só registra no log dele).
                // Nos dois, o ícone em uso é lido de novo abaixo.
            }
            return current();
        },
        notice: os === 'android' ? ANDROID_NOTICE : undefined,
    };
}
