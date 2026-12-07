import { colors as lightColors, darkColors } from '@fithub/design-tokens';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as ReactNative from 'react-native';

import { navigationTheme, stackOptionsFor, tabBarOptionsFor } from '../features/profile/navigationTheme';
import { ThemeChoice } from '../features/profile/ThemeChoice';
import { Screen } from './Screen';
import { Text } from './Text';
import { statusBarStyleFor, ThemeProvider, useColors, useTheme, type ThemeStore } from './ThemeProvider';

jest.mock('expo-secure-store', () => ({ __esModule: true }));

/** O esquema do aparelho nos testes: claro por padrão. */
let systemScheme: 'light' | 'dark' = 'light';
jest.spyOn(ReactNative, 'useColorScheme').mockImplementation(() => systemScheme);

afterEach(() => {
    systemScheme = 'light';
});

function memoryStore(saved: string | null = null): ThemeStore & { written: string[] } {
    const written: string[] = [];
    return {
        written,
        read: jest.fn(async () => saved),
        write: jest.fn(async (value) => {
            written.push(value);
        }),
    };
}

/** Mostra o esquema e o fundo em uso, para o teste conferir. */
function Probe() {
    const { scheme } = useTheme();
    const colors = useColors();
    return <Text testID="probe">{`${scheme} ${colors.background}`}</Text>;
}

describe('tema do app (DEV-0219)', () => {
    it('fora do provedor, vale o claro', async () => {
        await render(<Probe />);
        expect(screen.getByTestId('probe')).toHaveTextContent(`light ${lightColors.background}`);
    });

    it('de acordo com o aparelho (o padrão), segue o esquema do sistema', async () => {
        systemScheme = 'dark';
        await render(
            <ThemeProvider store={memoryStore()}>
                <Probe />
            </ThemeProvider>,
        );
        expect(screen.getByTestId('probe')).toHaveTextContent(`dark ${darkColors.background}`);
    });

    it('de acordo com o aparelho, troca junto quando o sistema muda com o app aberto', async () => {
        const store = memoryStore();
        // Um elemento novo a cada render, como o sistema faz ao avisar a troca: o mesmo elemento o React pularia.
        const tree = () => (
            <ThemeProvider store={store}>
                <Probe />
            </ThemeProvider>
        );
        await render(tree());
        expect(screen.getByTestId('probe')).toHaveTextContent(`light ${lightColors.background}`);

        systemScheme = 'dark';
        await screen.rerender(tree());
        expect(screen.getByTestId('probe')).toHaveTextContent(`dark ${darkColors.background}`);
    });

    it('a escolha guardada vale sobre o aparelho', async () => {
        systemScheme = 'dark';
        await render(
            <ThemeProvider store={memoryStore('light')}>
                <Probe />
            </ThemeProvider>,
        );
        await waitFor(() =>
            expect(screen.getByTestId('probe')).toHaveTextContent(`light ${lightColors.background}`),
        );
    });

    it('valor desconhecido no aparelho é ignorado, e o tema segue o sistema', async () => {
        systemScheme = 'dark';
        const store = memoryStore('azul');
        await render(
            <ThemeProvider store={store}>
                <Probe />
            </ThemeProvider>,
        );
        await waitFor(() => expect(store.read).toHaveBeenCalled());
        expect(screen.getByTestId('probe')).toHaveTextContent(`dark ${darkColors.background}`);
    });

    it('no Perfil, escolher "Escuro" troca as telas na hora e guarda a escolha', async () => {
        const user = userEvent.setup();
        const store = memoryStore();
        await render(
            <ThemeProvider store={store}>
                <ThemeChoice />
                <Probe />
            </ThemeProvider>,
        );

        expect(screen.getByRole('radio', { name: 'De acordo com o aparelho' })).toBeChecked();
        await user.press(screen.getByRole('radio', { name: 'Escuro' }));

        expect(screen.getByTestId('probe')).toHaveTextContent(`dark ${darkColors.background}`);
        expect(screen.getByRole('radio', { name: 'Escuro' })).toBeChecked();
        expect(store.written).toEqual(['dark']);
    });

    it('a escolha feita antes de terminar a leitura do aparelho não é sobrescrita por ela', async () => {
        const user = userEvent.setup();
        let finishRead: (value: string | null) => void = () => undefined;
        const store: ThemeStore = {
            read: () => new Promise((resolve) => (finishRead = resolve)),
            write: jest.fn(async () => undefined),
        };
        await render(
            <ThemeProvider store={store}>
                <ThemeChoice />
                <Probe />
            </ThemeProvider>,
        );

        await user.press(screen.getByRole('radio', { name: 'Escuro' }));
        await act(async () => finishRead('light'));

        expect(screen.getByTestId('probe')).toHaveTextContent(`dark ${darkColors.background}`);
        expect(screen.getByRole('radio', { name: 'Escuro' })).toBeChecked();
    });

    it('uma tela inteira troca as cores com o tema', async () => {
        const user = userEvent.setup();
        await render(
            <ThemeProvider store={memoryStore()}>
                <Screen title="Teste">
                    <ThemeChoice />
                </Screen>
            </ThemeProvider>,
        );

        expect(screen.getByText('Teste')).toHaveStyle({ color: lightColors.text });
        await user.press(screen.getByRole('radio', { name: 'Escuro' }));
        expect(screen.getByText('Teste')).toHaveStyle({ color: darkColors.text });
        await act(async () => undefined);
    });
});

// Critério 3 (DEV-0219, QA do PR #442): sem "automatic" no app.json, o sistema informa sempre o claro num aparelho real,
// e "de acordo com o aparelho" nunca escurece. Os testes acima simulam o esquema; este confere a configuração do app.
describe('configuração do app', () => {
    it('o app deixa o sistema informar o esquema claro ou escuro', () => {
        const config = JSON.parse(readFileSync(join(__dirname, '..', '..', 'app.json'), 'utf8')) as {
            expo: {
                userInterfaceStyle?: string;
                ios?: { userInterfaceStyle?: string };
                android?: { userInterfaceStyle?: string };
            };
        };
        expect(config.expo.userInterfaceStyle).toBe('automatic');
        // Uma chave por plataforma venceria a geral.
        expect(config.expo.ios?.userInterfaceStyle).toBeUndefined();
        expect(config.expo.android?.userInterfaceStyle).toBeUndefined();
    });

    // DEV-0239: no Android em build próprio, o "automatic" só chega ao aparelho pelo expo-system-ui; sem ele, o
    // "de acordo com o aparelho" fica sempre claro (no Expo Go e no iPhone funciona sem o pacote).
    it('o Android em build próprio aplica o automatic pelo expo-system-ui', () => {
        const pkg = JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8')) as {
            dependencies?: Record<string, string>;
        };
        expect(pkg.dependencies?.['expo-system-ui']).toBeDefined();
    });
});

// Critério 4 (DEV-0219): a barra de status, o cabeçalho e a barra de abas acompanham o tema, cada um com a sua asserção.
describe('barra de status, cabeçalho e abas no tema', () => {
    it('a barra de status tem texto escuro no claro e claro no escuro', () => {
        expect(statusBarStyleFor('light')).toBe('dark');
        expect(statusBarStyleFor('dark')).toBe('light');
    });

    it.each([
        ['claro', lightColors],
        ['escuro', darkColors],
    ])('no tema %s, o cabeçalho e as abas usam as cores do tema', (_, palette) => {
        const header = stackOptionsFor(palette);
        expect(header.headerStyle).toEqual({ backgroundColor: palette.background });
        expect(header.headerTitleStyle).toMatchObject({ color: palette.text });
        expect(header.contentStyle).toEqual({ backgroundColor: palette.background });

        const tabBar = tabBarOptionsFor(palette);
        expect(tabBar.tabBarStyle).toEqual({
            backgroundColor: palette.surface,
            borderTopColor: palette.divider,
        });
        expect(tabBar.tabBarActiveTintColor).toBe(palette.accent);

        const navigation = navigationTheme(palette);
        expect(navigation.colors).toMatchObject({
            background: palette.background,
            card: palette.surface,
            text: palette.text,
        });
    });
});

// Nenhuma tela usa a paleta clara fixa (DEV-0219): as cores vêm do tema em uso, por useColors ou useStyles.
const root = join(__dirname, '..');
// Qualquer caminho: a camada ui, o ui/theme ou o próprio pacote de tokens (Code Review do PR #442).
const STATIC_PALETTE =
    /import \{[^}]*\b(?:colors|darkColors)\b[^}]*\} from '(?:[./]*ui(?:\/theme|\/index)?|\.\/theme|\.\/index|@fithub\/design-tokens)'/;

function sourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return sourceFiles(path);
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
    });
}

describe('paleta do tema', () => {
    it('nenhuma tela ou componente importa a paleta clara fixa', () => {
        const files = [...sourceFiles(root), join(root, '..', 'App.tsx')];
        const offenders = files
            .filter((file) => STATIC_PALETTE.test(readFileSync(file, 'utf8')))
            .map((file) => relative(root, file));
        expect(offenders).toEqual([]);
    });
});
