import { act, render, screen, userEvent } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import App from './App';
import { fakeGateway, fakeStore } from './src/features/auth/fakes';
import { createSession } from './src/features/auth/session';

// O status do serviço não é assunto destes testes; os módulos nativos do Expo não rodam no Jest.
jest.mock('./src/features/status/ServiceStatus', () => ({ ServiceStatus: () => null }));
/** Os tokens de convite que a área do cliente recebeu do App (DEV-0229). */
const mockReceivedInvitations: string[] = [];
/** Quantas vezes a área do cliente foi montada: a justificativa do Health Connect (DEV-0351) não a desmonta. */
const mockClientAreaMounts = { count: 0 };
// A área do cliente tem testes próprios (ClientArea.test.tsx). Como ela, o falso mostra o "Sair" (no Perfil, nas abas da
// DEV-0196) e o liga ao `onSignOut` que o App passa.
jest.mock('./src/features/profile/ClientArea', () => {
    const { Button, Screen } = jest.requireActual('./src/ui');
    const { useEffect } = jest.requireActual<typeof import('react')>('react');
    return {
        ClientArea: ({
            onSignOut,
            pendingInvitationToken,
        }: {
            onSignOut: () => void;
            pendingInvitationToken?: string;
        }) => {
            // A área do cliente guarda o token na primeira vez que o recebe; o App o esquece em seguida.
            if (pendingInvitationToken) mockReceivedInvitations.push(pendingInvitationToken);
            useEffect(() => {
                mockClientAreaMounts.count += 1;
            }, []);
            return (
                <Screen title="Área do cliente">
                    <Button onPress={onSignOut}>Sair</Button>
                </Screen>
            );
        },
    };
});
jest.mock('expo-auth-session', () => ({ __esModule: true }));
jest.mock('expo-secure-store', () => ({ __esModule: true }));
// A barra de status nativa não roda no Jest: o falso guarda o estilo que o App pede (DEV-0219).
const mockStatusBarStyles: string[] = [];
jest.mock('expo-status-bar', () => ({
    StatusBar: ({ style }: { style: string }) => {
        mockStatusBarStyles.push(style);
        return null;
    },
}));

function setup(storedRefreshToken?: string) {
    const gateway = fakeGateway();
    const store = fakeStore(storedRefreshToken);
    return { gateway, store, session: createSession(gateway, store) };
}

/** Links abertos pelo sistema, sob controle do teste: o inicial e os que chegam com o app aberto. */
function fakeLinks(initial?: string) {
    const handlers: ((event: { url: string }) => void)[] = [];
    return {
        getInitialURL: () => Promise.resolve(initial ?? null),
        addEventListener: (_type: 'url', handler: (event: { url: string }) => void) => {
            handlers.push(handler);
            return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
        },
        open: (url: string) => handlers.forEach((handler) => handler({ url })),
    };
}

const TOKEN = 'token-do-convite-1234567890';

describe('App', () => {
    it('a barra de status acompanha o tema do aparelho (DEV-0219)', async () => {
        const scheme = jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('dark');
        const { session } = setup();
        await render(<App session={session} />);

        await screen.findByRole('button', { name: 'Entrar' });
        expect(mockStatusBarStyles.at(-1)).toBe('light');
        scheme.mockRestore();
    });

    it('o link aberto com o app na tela de entrada não se perde: depois do cadastro, vai para o aceite (DEV-0229)', async () => {
        mockReceivedInvitations.length = 0;
        const { session, gateway } = setup();
        const links = fakeLinks();
        await render(<App session={session} linkSource={links} />);
        await screen.findByRole('button', { name: 'Entrar' });

        await act(() => links.open(`fithub://convite/${TOKEN}`));
        // A consulta sem login falha aqui (sem API no Jest): a tela continua a de sempre, com o token guardado.
        await userEvent.press(screen.getByRole('button', { name: 'Criar conta' }));

        expect(await screen.findByRole('button', { name: 'Sair' })).toBeOnTheScreen();
        expect(mockReceivedInvitations).toContain(TOKEN);
        expect(gateway.calls).toContain('signUp');
    });

    it('o link que abriu o app chega à área do cliente depois do login (DEV-0229)', async () => {
        mockReceivedInvitations.length = 0;
        const { session } = setup();
        await render(<App session={session} linkSource={fakeLinks(`fithub://convite/${TOKEN}`)} />);

        await userEvent.press(await screen.findByRole('button', { name: 'Entrar' }));

        expect(await screen.findByRole('button', { name: 'Sair' })).toBeOnTheScreen();
        expect(mockReceivedInvitations).toContain(TOKEN);
    });

    it('o convite entregue à área do cliente não volta depois de sair e entrar de novo (DEV-0229)', async () => {
        mockReceivedInvitations.length = 0;
        const { session } = setup();
        const links = fakeLinks();
        await render(<App session={session} linkSource={links} />);
        await screen.findByRole('button', { name: 'Entrar' });
        await act(() => links.open(`fithub://convite/${TOKEN}`));
        await userEvent.press(screen.getByRole('button', { name: 'Entrar' }));
        await userEvent.press(await screen.findByRole('button', { name: 'Sair' }));

        mockReceivedInvitations.length = 0;
        await userEvent.press(await screen.findByRole('button', { name: 'Entrar' }));

        expect(await screen.findByRole('button', { name: 'Sair' })).toBeOnTheScreen();
        expect(mockReceivedInvitations).toEqual([]);
    });

    it('sem sessão, mostra a tela de entrada', async () => {
        const { session } = setup();
        await render(<App session={session} />);

        expect(await screen.findByRole('button', { name: 'Entrar' })).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Sair' })).not.toBeOnTheScreen();
    });

    it('entrar leva à área do cliente e guarda o refresh token', async () => {
        const { session, store } = setup();
        await render(<App session={session} />);

        await userEvent.press(await screen.findByRole('button', { name: 'Entrar' }));

        expect(await screen.findByRole('button', { name: 'Sair' })).toBeOnTheScreen();
        expect(store.value).toBe('refresh-login');
    });

    it('ao reabrir o app com sessão guardada, vai direto para a área do cliente', async () => {
        const { session, gateway } = setup('refresh-guardado');
        await render(<App session={session} />);

        expect(await screen.findByRole('button', { name: 'Sair' })).toBeOnTheScreen();
        expect(gateway.calls).toEqual(['refresh:refresh-guardado']);
    });

    it('sessão guardada inválida leva à tela de entrada', async () => {
        const { session, gateway, store } = setup('refresh-revogado');
        gateway.refreshMode = 'invalid';
        await render(<App session={session} />);

        expect(await screen.findByRole('button', { name: 'Entrar' })).toBeOnTheScreen();
        expect(store.value).toBeUndefined();
    });

    it('sem conexão ao abrir, avisa e tenta de novo pelo botão, sem perder a sessão guardada', async () => {
        const { session, gateway, store } = setup('refresh-guardado');
        gateway.refreshMode = 'offline';
        await render(<App session={session} />);

        expect(await screen.findByRole('alert')).toHaveTextContent(/Não foi possível falar com o FitHub/);
        expect(store.value).toBe('refresh-guardado');

        gateway.refreshMode = 'ok';
        await userEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByRole('button', { name: 'Sair' })).toBeOnTheScreen();
    });

    it('falha no login mostra o erro e deixa tentar de novo', async () => {
        const { session, gateway } = setup();
        gateway.signInResult = new Error('O login não foi concluído.');
        await render(<App session={session} />);

        await userEvent.press(await screen.findByRole('button', { name: 'Entrar' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(/Não foi possível entrar/);
        expect(screen.getByRole('button', { name: 'Entrar' })).toBeOnTheScreen();
    });

    it('sair volta para a tela de entrada e apaga o que foi guardado', async () => {
        const { session, gateway, store } = setup('refresh-guardado');
        await render(<App session={session} />);

        await userEvent.press(await screen.findByRole('button', { name: 'Sair' }));

        expect(await screen.findByRole('button', { name: 'Entrar' })).toBeOnTheScreen();
        expect(store.value).toBeUndefined();
        expect(gateway.calls).toContain('signOut:refresh-renewed-1');
    });
    describe('justificativa do Health Connect (DEV-0351)', () => {
        const RATIONALE = 'fithub://health-connect/rationale';

        it('o link que abriu o app mostra a justificativa sem login, e voltar leva à tela de entrada', async () => {
            const { session } = setup();
            await render(<App session={session} linkSource={fakeLinks(RATIONALE)} />);

            expect(
                await screen.findByRole('header', { name: 'Seus dados de saúde no FitHub' }),
            ).toBeOnTheScreen();
            await userEvent.press(screen.getByRole('button', { name: 'Voltar ao FitHub' }));

            expect(
                screen.queryByRole('header', { name: 'Seus dados de saúde no FitHub' }),
            ).not.toBeOnTheScreen();
            expect(await screen.findByRole('button', { name: 'Entrar' })).toBeOnTheScreen();
        });

        it('com o app aberto e a sessão, abre por cima da área logada, que continua montada', async () => {
            const { session } = setup('refresh-guardado');
            const links = fakeLinks();
            await render(<App session={session} linkSource={links} />);
            await screen.findByRole('button', { name: 'Sair' });
            mockClientAreaMounts.count = 0;

            await act(() => links.open(`${RATIONALE}?origem=health-connect`));

            expect(screen.getByRole('header', { name: 'Seus dados de saúde no FitHub' })).toBeOnTheScreen();
            await userEvent.press(screen.getByRole('button', { name: 'Voltar ao FitHub' }));
            expect(screen.getByRole('button', { name: 'Sair' })).toBeOnTheScreen();
            // A pessoa volta para onde estava: a área logada não foi desmontada nem montada de novo.
            expect(mockClientAreaMounts.count).toBe(0);
        });

        it('outro link do app não abre a justificativa', async () => {
            const { session } = setup();
            await render(<App session={session} linkSource={fakeLinks('fithub://health-connect/outra')} />);

            await screen.findByRole('button', { name: 'Entrar' });
            expect(
                screen.queryByRole('header', { name: 'Seus dados de saúde no FitHub' }),
            ).not.toBeOnTheScreen();
        });
    });
});
