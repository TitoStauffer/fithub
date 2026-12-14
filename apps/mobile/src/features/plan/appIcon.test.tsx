import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import type { ClientEntitlement } from '../../lib/api';
import { ANDROID_NOTICE, nativeAppIconPlatform, type AppIcon, type AppIconPlatform } from './appIcon';
import { AppIconChoice, AppIconReset } from './AppIconChoice';
import type { PlanApi } from './plan';
import { PlanProvider } from './PlanProvider';

// Telas no Jest: com os testes em paralelo, o primeiro render passa dos 5 s padrão.
jest.setTimeout(20_000);

// O módulo nativo simulado: a camada traduz os nomes dele nos ícones do app (DEV-0349).
const mockModule = {
    supportsAlternateIcons: true,
    getAppIconName: jest.fn<string | null, []>(),
    setAlternateAppIcon: jest.fn<Promise<string | null>, [string | null]>(),
};
jest.mock('expo-alternate-app-icons', () => mockModule);

const FREE: ClientEntitlement = { plan: 'FREE', linkedUntil: null };
const PLUS: ClientEntitlement = { plan: 'PLUS', reason: 'LINKED', linkedUntil: '2027-02-28' };

function planApi(found: ClientEntitlement | Error): PlanApi {
    return {
        fetchEntitlement: jest.fn(async () => {
            if (found instanceof Error) throw found;
            return found;
        }),
    };
}

/** O aparelho simulado: guarda o ícone em uso; `undefined` é o aparelho que não troca ícone. */
function fakePlatform(start: AppIcon | undefined, notice?: string) {
    let icon = start;
    return {
        notice,
        current: jest.fn(async () => icon),
        change: jest.fn(async (next: AppIcon) => {
            if (icon !== undefined) icon = next;
            return icon;
        }),
    } satisfies AppIconPlatform;
}

async function renderChoice(plan: ClientEntitlement | Error, platform: AppIconPlatform) {
    await render(
        <PlanProvider api={planApi(plan)}>
            <AppIconChoice platform={platform} />
        </PlanProvider>,
    );
}

async function renderReset(plan: ClientEntitlement | Error, platform: AppIconPlatform) {
    const api = planApi(plan);
    await render(
        <PlanProvider api={api}>
            <AppIconReset platform={platform} />
        </PlanProvider>,
    );
    await waitFor(() => expect(api.fetchEntitlement).toHaveBeenCalled());
}

/** Deixa as promessas pendentes (plano, ícone em uso) terminarem antes de conferir o que não aconteceu. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ícone do app pelo módulo nativo', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockModule.supportsAlternateIcons = true;
        mockModule.getAppIconName.mockReturnValue(null);
        mockModule.setAlternateAppIcon.mockImplementation(async (name) => {
            mockModule.getAppIconName.mockReturnValue(name);
            return name;
        });
    });

    it('lê o ícone em uso pelo nome do plugin: sem nome, é a principal', async () => {
        const platform = nativeAppIconPlatform('ios');
        await expect(platform.current()).resolves.toBe('main');

        mockModule.getAppIconName.mockReturnValue('Dark');
        await expect(platform.current()).resolves.toBe('dark');
        mockModule.getAppIconName.mockReturnValue('Mono');
        await expect(platform.current()).resolves.toBe('mono');
    });

    it('troca pelo nome do plugin, volta para a principal com null e devolve o ícone lido de novo', async () => {
        const platform = nativeAppIconPlatform('android');

        await expect(platform.change('mono')).resolves.toBe('mono');
        expect(mockModule.setAlternateAppIcon).toHaveBeenLastCalledWith('Mono');

        await expect(platform.change('main')).resolves.toBe('main');
        expect(mockModule.setAlternateAppIcon).toHaveBeenLastCalledWith(null);
    });

    it('se o sistema recusa a troca, não rejeita e devolve o ícone que ficou', async () => {
        mockModule.getAppIconName.mockReturnValue('Dark');
        mockModule.setAlternateAppIcon.mockRejectedValue(new Error('em segundo plano'));

        await expect(nativeAppIconPlatform('ios').change('mono')).resolves.toBe('dark');
    });

    it('fora do iPhone e do Android, não troca ícone nem chama o módulo', async () => {
        const platform = nativeAppIconPlatform('web');

        await expect(platform.current()).resolves.toBeUndefined();
        await expect(platform.change('dark')).resolves.toBeUndefined();
        expect(mockModule.getAppIconName).not.toHaveBeenCalled();
        expect(mockModule.setAlternateAppIcon).not.toHaveBeenCalled();
    });

    it('no aparelho que não aceita ícone alternativo, não troca nem chama o módulo', async () => {
        mockModule.supportsAlternateIcons = false;
        const platform = nativeAppIconPlatform('ios');

        await expect(platform.current()).resolves.toBeUndefined();
        await expect(platform.change('dark')).resolves.toBeUndefined();
        expect(mockModule.setAlternateAppIcon).not.toHaveBeenCalled();
    });

    it('só o Android avisa que o app pode fechar na troca', () => {
        expect(nativeAppIconPlatform('android').notice).toBe(ANDROID_NOTICE);
        expect(nativeAppIconPlatform('ios').notice).toBeUndefined();
    });
});

describe('escolha do ícone no Perfil', () => {
    it('com o Plus, mostra a principal, o escuro e o preto e branco, com o ícone em uso marcado', async () => {
        await renderChoice(PLUS, fakePlatform('main'));

        expect(await screen.findByRole('header', { name: 'Ícone do app' })).toBeOnTheScreen();
        expect(screen.getByRole('radio', { name: 'Principal' })).toBeChecked();
        expect(screen.getByRole('radio', { name: 'Escuro' })).not.toBeChecked();
        expect(screen.getByRole('radio', { name: 'Preto e branco' })).not.toBeChecked();
    });

    it('com o Plus, troca o ícone no toque e marca o novo', async () => {
        const user = userEvent.setup();
        const platform = fakePlatform('main');
        await renderChoice(PLUS, platform);

        await user.press(await screen.findByRole('radio', { name: 'Escuro' }));

        expect(platform.change).toHaveBeenCalledWith('dark');
        expect(await screen.findByRole('radio', { name: 'Escuro' })).toBeChecked();
        expect(screen.getByRole('radio', { name: 'Principal' })).not.toBeChecked();
    });

    it('com a troca em andamento, o segundo toque não pede outra', async () => {
        const user = userEvent.setup();
        const platform = fakePlatform('main');
        let finish: (icon: AppIcon) => void = () => undefined;
        platform.change.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
        await renderChoice(PLUS, platform);

        await user.press(await screen.findByRole('radio', { name: 'Escuro' }));
        await user.press(screen.getByRole('radio', { name: 'Preto e branco' }));
        expect(platform.change).toHaveBeenCalledTimes(1);

        await act(async () => finish('dark'));
        expect(screen.getByRole('radio', { name: 'Escuro' })).toBeChecked();
    });

    it('no Android, avisa que o app pode fechar na troca', async () => {
        await renderChoice(PLUS, fakePlatform('main', ANDROID_NOTICE));

        expect(await screen.findByText(ANDROID_NOTICE)).toBeOnTheScreen();
    });

    it('no grátis, mostra a opção como vantagem do Plus, sem as opções, sem preço nem link', async () => {
        const platform = fakePlatform('main');
        await renderChoice(FREE, platform);

        expect(await screen.findByText('Disponível no Plus')).toBeOnTheScreen();
        expect(
            screen.getByText('Escolha o ícone do app: o principal, o escuro ou o preto e branco.'),
        ).toBeOnTheScreen();
        expect(screen.queryByRole('radio')).toBeNull();
        const tree = JSON.stringify(screen.toJSON());
        expect(tree).not.toMatch(/R\$|preço|https?:|assine|assinar/i);
        expect(screen.queryByRole('link')).toBeNull();
        expect(platform.change).not.toHaveBeenCalled();
    });

    it.each([
        ['no Plus', PLUS],
        ['no grátis', FREE],
    ])('no aparelho que não troca ícone, nada aparece, %s', async (_, plan) => {
        const platform = fakePlatform(undefined);
        await renderChoice(plan, platform);
        await waitFor(() => expect(platform.current).toHaveBeenCalled());
        await settle();

        expect(screen.queryByText('Ícone do app')).toBeNull();
        expect(screen.queryByText('Disponível no Plus')).toBeNull();
    });

    it('sem a leitura do plano, a escolha não aparece', async () => {
        await renderChoice(new Error('fora do ar'), fakePlatform('dark'));
        await settle();

        expect(screen.queryByRole('radio')).toBeNull();
        expect(screen.queryByText('Disponível no Plus')).toBeNull();
    });
});

describe('ícone ao perder o Plus', () => {
    it('no grátis, o ícone alternativo volta para a principal ao abrir o app', async () => {
        const platform = fakePlatform('dark');
        await renderReset(FREE, platform);

        await waitFor(() => expect(platform.change).toHaveBeenCalledWith('main'));
        await expect(platform.current()).resolves.toBe('main');
    });

    it('no grátis com a principal, não pede troca (o iPhone avisaria a cada abertura)', async () => {
        const platform = fakePlatform('main');
        await renderReset(FREE, platform);
        await settle();

        expect(platform.change).not.toHaveBeenCalled();
    });

    it('com o Plus, o ícone escolhido fica', async () => {
        const platform = fakePlatform('mono');
        await renderReset(PLUS, platform);
        await settle();

        expect(platform.change).not.toHaveBeenCalled();
    });

    it('sem a leitura do plano, o ícone fica: a falha de rede não tira o ícone de quem tem o Plus', async () => {
        const platform = fakePlatform('mono');
        await renderReset(new Error('fora do ar'), platform);
        await settle();

        expect(platform.change).not.toHaveBeenCalled();
    });
});
