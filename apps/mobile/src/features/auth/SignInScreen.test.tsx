import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { colors, paletteFor } from '@fithub/design-tokens';

import { ApiProblemError } from '../../lib/api';
import { ThemeProvider } from '../../ui';
import type { ThemeStore } from '../../ui/ThemeProvider';
import { SignInScreen } from './SignInScreen';

// A tela só chama a sessão; o Keycloak e o navegador ficam de fora.
const mockSession = { signIn: jest.fn(), signUp: jest.fn() };
jest.mock('./SessionProvider', () => ({ useSession: () => ({ session: mockSession }) }));

beforeEach(() => {
    mockSession.signIn.mockReset().mockResolvedValue(undefined);
    mockSession.signUp.mockReset().mockResolvedValue(undefined);
});

it('abre com o nome e a frase no centro, "Entrar" como ação principal e "Criar conta" como link (DEV-0340)', async () => {
    await render(<SignInScreen />);

    expect(screen.getByRole('header', { name: 'FitHub' })).toBeOnTheScreen();
    expect(
        screen.getByText('Seu treino, sua dieta e sua evolução, junto com quem te acompanha.'),
    ).toBeOnTheScreen();
    // Uma ação principal por tela: só o "Entrar" vai no destaque; "Criar conta" é o link discreto.
    expect(screen.getByRole('button', { name: 'Entrar' })).toHaveStyle({ backgroundColor: colors.accent });
    expect(screen.getByRole('button', { name: 'Criar conta' })).toHaveStyle({
        backgroundColor: 'transparent',
    });
});

it('no modo escuro, a ação principal usa o destaque do escuro (DEV-0340)', async () => {
    const dark: ThemeStore = { read: async () => 'dark', write: async () => undefined };
    await render(
        <ThemeProvider store={dark}>
            <SignInScreen />
        </ThemeProvider>,
    );

    await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Entrar' })).toHaveStyle({
            backgroundColor: paletteFor('dark').accent,
        }),
    );
});

it('"Entrar" abre o login e não o cadastro', async () => {
    const user = userEvent.setup();
    await render(<SignInScreen />);

    await user.press(screen.getByRole('button', { name: 'Entrar' }));

    expect(mockSession.signIn).toHaveBeenCalledTimes(1);
    expect(mockSession.signUp).not.toHaveBeenCalled();
});

it('"Criar conta" abre o cadastro e não o login', async () => {
    const user = userEvent.setup();
    await render(<SignInScreen />);

    await user.press(screen.getByRole('button', { name: 'Criar conta' }));

    expect(mockSession.signUp).toHaveBeenCalledTimes(1);
    expect(mockSession.signIn).not.toHaveBeenCalled();
});

it('com o navegador aberto, os dois botões ficam desabilitados', async () => {
    const user = userEvent.setup();
    mockSession.signUp.mockReturnValue(new Promise(() => undefined));
    await render(<SignInScreen />);

    await user.press(screen.getByRole('button', { name: 'Criar conta' }));

    expect(await screen.findByRole('button', { name: 'Abrindo o cadastro…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled();
});

it.each([
    ['Entrar', 'signIn', 'Não foi possível entrar. Tente de novo.'],
    ['Criar conta', 'signUp', 'Não foi possível criar a conta. Tente de novo.'],
] as const)('falha em "%s" avisa e libera os botões', async (label, action, message) => {
    const user = userEvent.setup();
    mockSession[action].mockRejectedValue(new Error('sem rede'));
    await render(<SignInScreen />);

    await user.press(screen.getByRole('button', { name: label }));

    expect(await screen.findByText(message)).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByRole('button', { name: label })).toBeEnabled());
});

describe('com o link de um convite (DEV-0229)', () => {
    const paula = {
        professionalName: 'Paula Souza',
        professionalType: 'PERSONAL_TRAINER' as const,
        email: 'convidada@example.com',
    };

    it('mostra quem convida e "Criar conta" abre o cadastro com o e-mail do convite', async () => {
        const user = userEvent.setup();
        const lookup = jest.fn().mockResolvedValue(paula);
        await render(<SignInScreen invitationToken="token-do-link-1234567890" lookup={lookup} />);

        expect(await screen.findByRole('header', { name: 'Você recebeu um convite' })).toBeOnTheScreen();
        expect(lookup).toHaveBeenCalledWith('token-do-link-1234567890');
        expect(screen.getByText('Paula Souza')).toBeOnTheScreen();
        expect(screen.getByText('Personal trainer quer acompanhar você')).toBeOnTheScreen();
        expect(screen.getByText('convite para convidada@example.com')).toBeOnTheScreen();
        // Com convite, a ação principal é criar a conta, e entrar vira o link.
        expect(screen.getByRole('button', { name: 'Criar conta' })).toHaveStyle({
            backgroundColor: colors.accent,
        });
        expect(screen.getByRole('button', { name: 'Já tenho conta · Entrar' })).toHaveStyle({
            backgroundColor: 'transparent',
        });

        await user.press(screen.getByRole('button', { name: 'Criar conta' }));

        expect(mockSession.signUp).toHaveBeenCalledWith('convidada@example.com');
        expect(mockSession.signIn).not.toHaveBeenCalled();
    });

    it('"Já tenho conta · Entrar" abre o login', async () => {
        const user = userEvent.setup();
        await render(
            <SignInScreen invitationToken="token-do-link-1234567890" lookup={() => Promise.resolve(paula)} />,
        );

        await user.press(await screen.findByRole('button', { name: 'Já tenho conta · Entrar' }));

        expect(mockSession.signIn).toHaveBeenCalledTimes(1);
        expect(mockSession.signUp).not.toHaveBeenCalled();
    });

    it('o convite só por link mostra quem convida, sem e-mail, e o cadastro abre vazio', async () => {
        const user = userEvent.setup();
        const onlyLink = { ...paula, email: null };
        await render(
            <SignInScreen
                invitationToken="token-do-link-1234567890"
                lookup={() => Promise.resolve(onlyLink)}
            />,
        );

        expect(await screen.findByText('Paula Souza')).toBeOnTheScreen();
        expect(screen.queryByText(/convite para/)).not.toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Criar conta' }));

        expect(mockSession.signUp).toHaveBeenCalledWith(undefined);
    });

    it('o convite que não vale mais vira um aviso, e a tela volta ao normal', async () => {
        const user = userEvent.setup();
        const gone = () => Promise.reject(new ApiProblemError(410, 'Convite vencido.', {}));
        await render(<SignInScreen invitationToken="token-do-link-1234567890" lookup={gone} />);

        expect(
            await screen.findByText('Este convite não vale mais. Peça um novo ao profissional.'),
        ).toBeOnTheScreen();
        expect(screen.getByRole('header', { name: 'FitHub' })).toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Criar conta' }));

        expect(mockSession.signUp).toHaveBeenCalledWith(undefined);
    });

    it('o convite não encontrado deixa a tela como sempre, sem aviso', async () => {
        const lookup = jest.fn().mockRejectedValue(new ApiProblemError(404, 'Convite não encontrado.', {}));
        await render(<SignInScreen invitationToken="token-do-link-1234567890" lookup={lookup} />);

        await waitFor(() => expect(lookup).toHaveBeenCalled());
        expect(screen.getByRole('header', { name: 'FitHub' })).toBeOnTheScreen();
        expect(screen.queryByText(/não vale mais/)).not.toBeOnTheScreen();
    });
});
