import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith, type FakeAuthClient } from '@/features/auth/fakeAuthClient';
import type { Role } from '@/features/auth/authClient';

// As telas da área do profissional têm os testes delas; aqui só importa o menu e quem chega a cada área.
vi.mock('@/features/status/ServiceStatus', () => ({ ServiceStatus: () => null }));
vi.mock('@/features/home/HomePage', () => ({ HomePage: () => <h3>Home do profissional</h3> }));
vi.mock('@/features/clients/InvitationsPage', () => ({ InvitationsPage: () => null }));
vi.mock('@/features/onboarding/OnboardingPage', () => ({ OnboardingPage: () => <h2>Onboarding</h2> }));

let requests: string[];

beforeEach(() => {
    requests = [];
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL) => {
            requests.push(input instanceof URL ? input.href : typeof input === 'string' ? input : input.url);
            return Promise.resolve(
                new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }),
            );
        }),
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
});

function renderAt(path: string, client: FakeAuthClient) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider client={client}>
                <MemoryRouter initialEntries={[path]}>
                    <App />
                </MemoryRouter>
            </AuthProvider>
        </QueryClientProvider>,
    );
}

const as = (...roles: Role[]) => fakeAuthClient({ user: userWith(...roles) });
const adminMenu = () =>
    Array.from(screen.getByRole('navigation', { name: 'Administração' }).querySelectorAll('a'), (link) => [
        link.textContent,
        link.getAttribute('href'),
    ]);

describe('área do admin (DEV-0245)', () => {
    it('o admin entra em /admin com o menu próprio, o aviso do que nunca aparece e o "Sair"', async () => {
        renderAt('/admin', as('client', 'admin'));

        expect(await screen.findByRole('heading', { name: 'Painel do admin' })).toBeInTheDocument();
        expect(adminMenu()).toEqual([
            ['Início', '/admin'],
            ['Números', '/admin/numeros'],
            ['Usuários', '/admin/usuarios'],
            ['Registros a conferir', '/admin/registros'],
            ['Planos', '/admin/planos'],
        ]);
        expect(screen.getByRole('link', { name: 'Início' })).toHaveClass('bg-accent');
        expect(screen.getByText(/Dado de saúde nunca aparece/)).toBeInTheDocument();
        expect(screen.getByRole('complementary')).toHaveTextContent('Ana Teste');
        expect(screen.getAllByRole('button', { name: 'Sair' })).toHaveLength(1);
        // Dentro da área, sem o cabeçalho do topo, e um título de nível 1 só.
        expect(screen.queryByRole('banner')).not.toBeInTheDocument();
        expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent)).toEqual([
            'FitHub',
        ]);
    });

    it('pelo menu, o admin vai para a fila de registros dentro da área', async () => {
        const user = userEvent.setup();
        renderAt('/admin', as('admin'));

        await user.click(await screen.findByRole('link', { name: 'Registros a conferir' }));

        expect(await screen.findByText('Nenhum registro a conferir.')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Registros a conferir' })).toHaveClass('bg-accent');
        expect(screen.getByRole('navigation', { name: 'Administração' })).toBeInTheDocument();
    });

    it('o admin que também é profissional tem o caminho de volta para a área dele, e de lá para a do admin', async () => {
        const user = userEvent.setup();
        renderAt('/admin', as('client', 'personal', 'admin'));

        await screen.findByRole('navigation', { name: 'Administração' });
        expect(adminMenu()).toContainEqual(['Área do profissional', '/app']);
        await user.click(await screen.findByRole('link', { name: 'Área do profissional' }));
        expect(await screen.findByRole('heading', { name: 'Home do profissional' })).toBeInTheDocument();

        const professionalMenu = within(screen.getByRole('navigation', { name: 'Área do profissional' }));
        expect(professionalMenu.getByRole('link', { name: 'Administração' })).toHaveAttribute(
            'href',
            '/admin',
        );
    });

    it('endereço inexistente dentro da área mostra "Página não encontrada" com o menu do admin', async () => {
        renderAt('/admin/nada-aqui', as('admin'));

        expect(await screen.findByText('Página não encontrada')).toBeInTheDocument();
        expect(screen.getByRole('navigation', { name: 'Administração' })).toBeInTheDocument();
    });

    it.each([
        ['/admin', ['client']],
        ['/admin', ['client', 'personal']],
        ['/admin/registros', ['client', 'nutritionist']],
        ['/admin/registros', []],
        ['/admin/numeros', ['client', 'personal']],
    ] as const)(
        'sem o papel admin, %s se passa por endereço inexistente (papéis %j) e não chama a API',
        async (path, roles) => {
            renderAt(path, as(...roles));

            expect(await screen.findByText('Página não encontrada')).toBeInTheDocument();
            expect(screen.queryByRole('navigation', { name: 'Administração' })).not.toBeInTheDocument();
            expect(screen.queryByRole('heading', { name: 'Painel do admin' })).not.toBeInTheDocument();
            expect(screen.queryByRole('heading', { name: 'Acesso negado' })).not.toBeInTheDocument();
            // Igual ao endereço que não existe: o cabeçalho do topo, sem link para o admin.
            expect(screen.getByRole('banner')).toBeInTheDocument();
            expect(screen.queryByRole('link', { name: 'Administração' })).not.toBeInTheDocument();
            expect(requests).toEqual([]);
        },
    );

    it('o profissional sem o papel admin não vê o item "Administração" no menu', async () => {
        renderAt('/app', as('client', 'personal'));

        const menu = within(await screen.findByRole('navigation', { name: 'Área do profissional' }));
        expect(menu.queryByRole('link', { name: 'Administração' })).not.toBeInTheDocument();
    });

    it('sem sessão, /admin leva ao login, sem mostrar a área', async () => {
        const client = fakeAuthClient();
        renderAt('/admin', client);

        await waitFor(() => expect(client.calls.filter((call) => call.startsWith('login:'))).toHaveLength(1));
        expect(screen.queryByRole('navigation', { name: 'Administração' })).not.toBeInTheDocument();
        expect(requests).toEqual([]);
    });

    it('na entrada, quem é só admin vai para a área do admin', async () => {
        renderAt('/', as('client', 'admin'));

        expect(await screen.findByRole('heading', { name: 'Painel do admin' })).toBeInTheDocument();
    });
});
