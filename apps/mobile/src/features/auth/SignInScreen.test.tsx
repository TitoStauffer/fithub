import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { SignInScreen } from './SignInScreen';

// A tela só chama a sessão; o Keycloak e o navegador ficam de fora.
const mockSession = { signIn: jest.fn(), signUp: jest.fn() };
jest.mock('./SessionProvider', () => ({ useSession: () => ({ session: mockSession }) }));

beforeEach(() => {
    mockSession.signIn.mockReset().mockResolvedValue(undefined);
    mockSession.signUp.mockReset().mockResolvedValue(undefined);
});

it('abre direto com o título, "Entrar" e "Criar conta" na mesma tela (DEV-0248)', async () => {
    await render(<SignInScreen />);

    expect(screen.getByRole('header', { name: 'Entrar no FitHub' })).toBeOnTheScreen();
    expect(
        screen.getByText('Seu treino, sua dieta e sua evolução, junto com quem te acompanha.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Criar conta' })).toBeOnTheScreen();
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
