import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { ApiProblemError, type ClientLink, type ClientProfile, type InvitationPreview } from '../../lib/api';
import { ClientArea, type LinkSource } from '../profile/ClientArea';
import type { ProfileApi } from '../profile/profileApi';
import { tokenFromUrl, type LinksApi } from './linksApi';
import { LinksScreen } from './LinksScreen';

jest.mock('../auth/SessionProvider', () => ({ useSession: () => ({ apiFetch: jest.fn() }) }));
jest.mock('expo-secure-store', () => ({ __esModule: true }));
jest.mock('expo-auth-session', () => ({ __esModule: true }));

// Telas inteiras no Jest: com os testes em paralelo, o primeiro render passa dos 5 s padrão.
jest.setTimeout(20_000);

/** Títulos das pilhas montadas: no Jest, o cabeçalho nativo das abas (DEV-0196) guarda o título como propriedade. */
function headerTitles(): string[] {
    return [...JSON.stringify(screen.toJSON()).matchAll(/"title":"((?:[^"\\]|\\.)*)"/g)].map(
        ([, title]) => JSON.parse(`"${title}"`) as string,
    );
}

async function expectHeader(title: string) {
    await waitFor(() => expect(headerTitles()).toContain(title));
}

/** Abre a aba pelo nome que o leitor de tela anuncia. */
async function openProfileTab(user: ReturnType<typeof userEvent.setup>) {
    await user.press(await screen.findByRole('button', { name: 'Perfil, aba 5 de 5' }));
}

const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';

const PROFILE: ClientProfile = {
    name: 'Ana Cliente',
    birthDate: '1990-11-24',
    age: 35,
    gender: 'FEMALE',
    heightCm: 165,
    goal: 'HEALTH',
};

const PREVIEW: InvitationPreview = {
    kind: 'INVITATION',
    professionalName: 'Paula Personal',
    professionalType: 'PERSONAL_TRAINER',
    sharedData: ['PROFILE', 'HEALTH', 'ASSESSMENTS', 'PHOTOS'],
    expiresAt: '2026-11-30T12:00:00Z',
    termsVersion: 'v1',
    termsText: 'Ao aceitar, você autoriza este profissional a ver seus dados.',
    followUpMonths: 2,
};

const profileApi: ProfileApi = {
    fetchProfile: jest.fn(async () => PROFILE),
    saveProfile: jest.fn(),
    fetchHealthTerms: jest.fn(async () => ({ termsVersion: 'v1', termsText: 'termo', accepted: true })),
    fetchHealth: jest.fn(async () => null),
    saveHealth: jest.fn(),
};

function links(overrides: Partial<LinksApi> = {}): LinksApi {
    return {
        lookup: jest.fn(async () => PREVIEW),
        accept: jest.fn(async () => ({ id: 'link-1' })),
        list: jest.fn(async () => []),
        end: jest.fn(async () => ({ id: 'link-1', status: 'ENDED' as const })),
        ...overrides,
    };
}

/** Marca uma das opções do histórico de treinos no convite de personal (DEV-0228). */
async function chooseHistory(user: ReturnType<typeof userEvent.setup>, option: string) {
    await user.press(await screen.findByRole('radio', { name: option }));
}

function source(initialUrl: string | null = null): LinkSource {
    return {
        getInitialURL: async () => initialUrl,
        addEventListener: () => ({ remove: () => undefined }),
    };
}

describe('aceite do convite', () => {
    it('o link do convite abre a tela de aceite com o que será compartilhado e a versão do termo', async () => {
        const api = links();
        await render(
            <ClientArea api={profileApi} linksApi={api} linkSource={source(`fithub://convite/${TOKEN}`)} />,
        );

        await expectHeader('Paula Personal quer acompanhar você');
        expect(api.lookup).toHaveBeenCalledWith({ token: TOKEN });
        expect(await screen.findByText('• Seu perfil de saúde')).toBeOnTheScreen();
        expect(screen.getByText('• Suas fotos de evolução')).toBeOnTheScreen();
        expect(screen.getByText('Termo de consentimento, versão v1')).toBeOnTheScreen();
    });

    it('com o registro conferido, o convite mostra o selo; sem conferência, nada aparece (DEV-0268)', async () => {
        const verified = await render(
            <ClientArea
                api={profileApi}
                linksApi={links({
                    lookup: jest.fn(async () => ({ ...PREVIEW, professionalRegistrationVerified: true })),
                })}
                linkSource={source(`fithub://convite/${TOKEN}`)}
            />,
        );
        expect(await screen.findByLabelText('Registro conferido')).toBeOnTheScreen();
        expect(screen.getByText('O FitHub conferiu o registro no conselho.')).toBeOnTheScreen();
        await verified.unmount();

        await render(
            <ClientArea
                api={profileApi}
                linksApi={links({
                    lookup: jest.fn(async () => ({ ...PREVIEW, professionalRegistrationVerified: false })),
                })}
                linkSource={source(`fithub://convite/${TOKEN}`)}
            />,
        );
        expect(await screen.findByText('Termo de consentimento, versão v1')).toBeOnTheScreen();
        expect(screen.queryByLabelText('Registro conferido')).not.toBeOnTheScreen();
        expect(screen.queryByText(/conferiu o registro/)).not.toBeOnTheScreen();
    });

    it('a tela de aceite mostra por quanto tempo vai o acompanhamento (DEV-0226)', async () => {
        await render(
            <ClientArea
                api={profileApi}
                linksApi={links()}
                linkSource={source(`fithub://convite/${TOKEN}`)}
            />,
        );

        expect(
            await screen.findByText(
                'Acompanhamento de 2 meses a partir de hoje. Depois disso, o profissional deixa de ver os seus dados, a menos que renove.',
            ),
        ).toBeOnTheScreen();
    });

    it('só aceita com a confirmação explícita, e envia o consentimento com a versão mostrada', async () => {
        const user = userEvent.setup();
        const api = links();
        await render(
            <ClientArea api={profileApi} linksApi={api} linkSource={source(`fithub://convite/${TOKEN}`)} />,
        );

        const acceptButton = await screen.findByRole('button', { name: 'Aceitar' });
        expect(acceptButton).toBeDisabled();
        await user.press(acceptButton);
        expect(api.accept).not.toHaveBeenCalled();

        await user.press(screen.getByRole('checkbox', { name: 'Li e concordo em compartilhar esses dados' }));
        // No convite de personal, também falta a escolha do histórico (DEV-0228).
        expect(screen.getByRole('button', { name: 'Aceitar' })).toBeDisabled();
        await chooseHistory(user, 'Só a partir de hoje');
        await user.press(screen.getByRole('button', { name: 'Aceitar' }));

        expect(api.accept).toHaveBeenCalledWith({
            token: TOKEN,
            consent: true,
            termsVersion: 'v1',
            shareTrainingHistory: false,
        });
        await expectHeader('Meus vínculos');
        expect(api.list).toHaveBeenCalled();
    });

    it('recusar volta ao Perfil sem criar vínculo', async () => {
        const user = userEvent.setup();
        const api = links();
        await render(
            <ClientArea api={profileApi} linksApi={api} linkSource={source(`fithub://convite/${TOKEN}`)} />,
        );

        await user.press(await screen.findByRole('button', { name: 'Recusar' }));

        expect(api.accept).not.toHaveBeenCalled();
        expect(await screen.findByRole('button', { name: 'Editar perfil' })).toBeOnTheScreen();
    });

    it('aceita digitando o código do convite ou do profissional', async () => {
        const user = userEvent.setup();
        const api = links();
        await render(<ClientArea api={profileApi} linksApi={api} linkSource={source()} />);

        await openProfileTab(user);
        await user.press(await screen.findByRole('button', { name: 'Aceitar convite' }));
        await user.type(await screen.findByLabelText('Código do convite ou do profissional'), 'abcd-2345');
        await user.press(screen.getByRole('button', { name: 'Continuar' }));

        await expectHeader('Paula Personal quer acompanhar você');
        expect(api.lookup).toHaveBeenCalledWith({ code: 'abcd-2345' });
        await user.press(screen.getByRole('checkbox', { name: 'Li e concordo em compartilhar esses dados' }));
        await chooseHistory(user, 'Compartilhar meu histórico');
        await user.press(screen.getByRole('button', { name: 'Aceitar' }));
        expect(api.accept).toHaveBeenCalledWith({
            code: 'abcd-2345',
            consent: true,
            termsVersion: 'v1',
            shareTrainingHistory: true,
        });
    });

    it('código desconhecido e convite sem validade mostram a mensagem certa', async () => {
        const user = userEvent.setup();
        const lookup = jest
            .fn<Promise<InvitationPreview>, [{ token: string } | { code: string }]>()
            .mockRejectedValueOnce(new ApiProblemError(404, 'Convite não encontrado.', {}))
            .mockRejectedValueOnce(
                new ApiProblemError(410, 'Este convite não vale mais. Peça um novo ao profissional.', {}),
            );
        await render(<ClientArea api={profileApi} linksApi={links({ lookup })} linkSource={source()} />);
        await openProfileTab(user);
        await user.press(await screen.findByRole('button', { name: 'Aceitar convite' }));
        const field = await screen.findByLabelText('Código do convite ou do profissional');

        await user.type(field, 'ZZZZ9999');
        await user.press(screen.getByRole('button', { name: 'Continuar' }));
        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Convite não encontrado. Confira o código e tente de novo.',
        );

        await user.press(screen.getByRole('button', { name: 'Continuar' }));
        expect(
            await screen.findByText('Este convite não vale mais. Peça um novo ao profissional.'),
        ).toBeOnTheScreen();
    });

    it('com um personal ativo, a tela explica que é preciso encerrar o atual', async () => {
        const user = userEvent.setup();
        const accept = jest.fn(async () => {
            throw new ApiProblemError(
                409,
                'Você já tem um personal ativo. Encerre o vínculo atual antes de aceitar outro.',
                {},
            );
        });
        await render(
            <ClientArea
                api={profileApi}
                linksApi={links({ accept })}
                linkSource={source(`fithub://convite/${TOKEN}`)}
            />,
        );

        await user.press(
            await screen.findByRole('checkbox', { name: 'Li e concordo em compartilhar esses dados' }),
        );
        await chooseHistory(user, 'Compartilhar meu histórico');
        await user.press(screen.getByRole('button', { name: 'Aceitar' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Você já tem um personal ativo. Encerre o vínculo atual antes de aceitar outro.',
        );
        await expectHeader('Paula Personal quer acompanhar você');
    });

    it.each([
        ['sem reason (servidor de antes dele), o 409 com o nome oferece a troca', undefined, true],
        [
            'com reason de outro bloqueio, o 409 não oferece a troca mesmo com o nome',
            'LINK_NOT_ALLOWED',
            false,
        ],
    ])('%s (DEV-0346)', async (_title, reason, offers) => {
        const user = userEvent.setup();
        const accept = jest.fn(async () => {
            throw new ApiProblemError(
                409,
                'Você já tem um personal ativo. Encerre o vínculo atual antes de aceitar outro.',
                {},
                { currentProfessionalName: 'Rui', ...(reason ? { reason } : {}) },
            );
        });
        await render(
            <ClientArea
                api={profileApi}
                linksApi={links({ accept })}
                linkSource={source(`fithub://convite/${TOKEN}`)}
            />,
        );

        await user.press(
            await screen.findByRole('checkbox', { name: 'Li e concordo em compartilhar esses dados' }),
        );
        await chooseHistory(user, 'Compartilhar meu histórico');
        await user.press(screen.getByRole('button', { name: 'Aceitar' }));

        if (offers) {
            expect(await screen.findByText('Você já tem um personal ativo: Rui.')).toBeOnTheScreen();
            expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
        } else {
            expect(await screen.findByRole('alert')).toHaveTextContent(
                'Você já tem um personal ativo. Encerre o vínculo atual antes de aceitar outro.',
            );
            expect(screen.queryByText('Você já tem um personal ativo: Rui.')).not.toBeOnTheScreen();
        }
    });

    it('com outro personal ativo, a tela oferece a troca e só troca depois da confirmação (DEV-0227)', async () => {
        const user = userEvent.setup();
        const accept = jest.fn(async (body: { replaceCurrent?: boolean }) => {
            if (body.replaceCurrent) return { id: 'link-2' };
            throw new ApiProblemError(
                409,
                'Você já tem um personal ativo. Encerre o vínculo atual antes de aceitar outro.',
                {},
                { currentProfessionalName: 'Rui', reason: 'CURRENT_LINK_EXISTS' },
            );
        });
        await render(
            <ClientArea
                api={profileApi}
                linksApi={links({ accept: accept as LinksApi['accept'] })}
                linkSource={source(`fithub://convite/${TOKEN}`)}
            />,
        );

        await user.press(
            await screen.findByRole('checkbox', { name: 'Li e concordo em compartilhar esses dados' }),
        );
        await chooseHistory(user, 'Compartilhar meu histórico');
        await user.press(screen.getByRole('button', { name: 'Aceitar' }));

        expect(await screen.findByText('Você já tem um personal ativo: Rui.')).toBeOnTheScreen();
        expect(
            screen.getByText(
                'Ao trocar, Rui perde o acesso aos seus dados na hora e o vínculo com Rui se encerra. Você continua com todo o seu histórico.',
            ),
        ).toBeOnTheScreen();
        expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
        expect(accept).toHaveBeenCalledTimes(1);
        expect(accept.mock.calls[0]?.[0]).not.toHaveProperty('replaceCurrent');

        // Manter fecha a oferta sem trocar.
        await user.press(screen.getByRole('button', { name: 'Manter Rui' }));
        expect(screen.queryByText('Você já tem um personal ativo: Rui.')).not.toBeOnTheScreen();
        expect(accept).toHaveBeenCalledTimes(1);

        await user.press(screen.getByRole('button', { name: 'Aceitar' }));
        // Com o consentimento desmarcado, a troca não sai (FR-11).
        const consent = screen.getByRole('checkbox', { name: 'Li e concordo em compartilhar esses dados' });
        await user.press(consent);
        const swap = await screen.findByRole('button', { name: 'Trocar de personal' });
        expect(swap).toBeDisabled();
        await user.press(swap);
        expect(accept).toHaveBeenCalledTimes(2);

        await user.press(consent);
        await user.press(screen.getByRole('button', { name: 'Trocar de personal' }));
        await waitFor(() => expect(accept).toHaveBeenCalledTimes(3));
        expect(accept.mock.calls[2]?.[0]).toMatchObject({
            replaceCurrent: true,
            consent: true,
            shareTrainingHistory: true,
        });
    });

    it('no convite de personal, nenhuma opção do histórico vem marcada e o texto explica cada uma (DEV-0228)', async () => {
        await render(
            <ClientArea
                api={profileApi}
                linksApi={links()}
                linkSource={source(`fithub://convite/${TOKEN}`)}
            />,
        );

        expect(await screen.findByText('Seu histórico de treinos')).toBeOnTheScreen();
        expect(
            screen.getByText(
                'Paula Personal pode ver os treinos e os recordes que você registrou antes deste acompanhamento (com outros personais ou na sua própria ficha)?',
            ),
        ).toBeOnTheScreen();
        expect(screen.getByRole('radio', { name: 'Compartilhar meu histórico' })).not.toBeChecked();
        expect(screen.getByRole('radio', { name: 'Só a partir de hoje' })).not.toBeChecked();
        expect(
            screen.getByText('Ele vê só o que você registrar depois do aceite. O histórico continua seu.'),
        ).toBeOnTheScreen();
    });

    it('no convite de nutricionista, não há escolha do histórico e o aceite não a envia (DEV-0228)', async () => {
        const user = userEvent.setup();
        const api = links({
            lookup: jest.fn(async () => ({
                ...PREVIEW,
                professionalName: 'Nina Nutri',
                professionalType: 'NUTRITIONIST' as const,
            })),
        });
        await render(
            <ClientArea api={profileApi} linksApi={api} linkSource={source(`fithub://convite/${TOKEN}`)} />,
        );

        await user.press(
            await screen.findByRole('checkbox', { name: 'Li e concordo em compartilhar esses dados' }),
        );
        expect(screen.queryByText('Seu histórico de treinos')).not.toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Aceitar' }));

        expect(api.accept).toHaveBeenCalledWith({ token: TOKEN, consent: true, termsVersion: 'v1' });
        expect(jest.mocked(api.accept).mock.calls[0]?.[0]).not.toHaveProperty('shareTrainingHistory');
    });
});

describe('vínculos', () => {
    const LINKS: ClientLink[] = [
        { id: 'l1', professionalName: 'Paula', professionalType: 'PERSONAL_TRAINER', status: 'ACTIVE' },
        { id: 'l2', professionalName: 'Nina', professionalType: 'NUTRITIONIST', status: 'ENDED' },
    ];

    it('sem vínculo, convida com a ilustração (DEV-0200)', async () => {
        await render(<LinksScreen api={links()} onDone={jest.fn()} />);

        expect(await screen.findByText('Você ainda não tem vínculos.')).toBeOnTheScreen();
        expect(screen.getByTestId('illustration-links', { includeHiddenElements: true })).toBeOnTheScreen();
    });

    it('mostra os vínculos ativos e encerrados', async () => {
        await render(<LinksScreen api={links({ list: jest.fn(async () => LINKS) })} onDone={jest.fn()} />);

        expect(await screen.findByText('Personal trainer · Ativo')).toBeOnTheScreen();
        expect(screen.getByText('Nutricionista · Encerrado')).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Encerrar vínculo com Nina' })).not.toBeOnTheScreen();
    });

    it('só o vínculo com o registro conferido mostra o selo (DEV-0268)', async () => {
        const list = jest.fn(async () => [
            { ...LINKS[0], professionalRegistrationVerified: true },
            { ...LINKS[1], professionalRegistrationVerified: false },
        ]);
        await render(<LinksScreen api={links({ list })} onDone={jest.fn()} />);

        expect(await screen.findByText('Personal trainer · Ativo')).toBeOnTheScreen();
        expect(screen.getAllByLabelText('Registro conferido')).toHaveLength(1);
    });

    const NOW = new Date(2026, 10, 23, 10, 0);

    it('o vínculo ativo mostra até quando vai o acompanhamento (DEV-0226)', async () => {
        const list = jest.fn(async () => [{ ...LINKS[0], followUpUntil: '2027-02-23', expired: false }]);
        await render(<LinksScreen api={links({ list })} onDone={jest.fn()} now={NOW} />);

        expect(await screen.findByText('Acompanhamento até 23/02/2027')).toBeOnTheScreen();
        expect(screen.getByText('Personal trainer · Ativo')).toBeOnTheScreen();
    });

    it('de 7 dias antes até a data, o app avisa que o acompanhamento está acabando', async () => {
        const list = jest.fn(async () => [
            { ...LINKS[0], followUpUntil: '2026-11-30', expired: false },
            { ...LINKS[0], id: 'l3', professionalName: 'Nina', followUpUntil: '2026-11-23', expired: false },
            { ...LINKS[0], id: 'l4', professionalName: 'Rui', followUpUntil: '2026-12-01', expired: false },
            { ...LINKS[0], id: 'l5', professionalName: 'Lia', followUpUntil: '2026-11-24', expired: false },
        ]);
        await render(<LinksScreen api={links({ list })} onDone={jest.fn()} now={NOW} />);

        expect(
            await screen.findByText(
                'O acompanhamento com Paula termina em 7 dias (30/11/2026). Para continuar, combine a renovação com Paula.',
            ),
        ).toBeOnTheScreen();
        expect(screen.getByText(/O acompanhamento com Nina termina hoje \(23\/11\/2026\)/)).toBeOnTheScreen();
        expect(
            screen.getByText(/O acompanhamento com Lia termina amanhã \(24\/11\/2026\)/),
        ).toBeOnTheScreen();
        // A 8 dias, ainda sem aviso.
        expect(screen.getByText('Acompanhamento até 01/12/2026')).toBeOnTheScreen();
    });

    it('vencido, o app explica que o profissional não vê mais os dados e até quando ele renova', async () => {
        const user = userEvent.setup();
        const api = links({
            list: jest.fn(async () => [{ ...LINKS[0], followUpUntil: '2026-11-20', expired: true }]),
        });
        await render(<LinksScreen api={api} onDone={jest.fn()} now={NOW} />);

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'O acompanhamento com Paula venceu em 20/11/2026. Paula não vê mais os seus dados. Ainda dá para renovar até 20/12/2026: combine com Paula. Depois disso, o vínculo se encerra.',
        );
        expect(screen.getByText('Personal trainer · Vencido')).toBeOnTheScreen();
        // O cliente continua podendo encerrar.
        await user.press(screen.getByRole('button', { name: 'Encerrar vínculo com Paula' }));
        await user.press(screen.getByRole('button', { name: 'Confirmar encerramento' }));
        expect(api.end).toHaveBeenCalledWith('l1');
    });

    it('o vínculo encerrado pelo sistema aparece como encerrado, sem aviso de data', async () => {
        const list = jest.fn(async () => [
            { ...LINKS[1], endedBy: 'SYSTEM' as never, followUpUntil: '2026-10-01', expired: false },
        ]);
        await render(<LinksScreen api={links({ list })} onDone={jest.fn()} now={NOW} />);

        expect(await screen.findByText('Nutricionista · Encerrado')).toBeOnTheScreen();
        expect(screen.queryByText(/Acompanhamento até|venceu|termina/)).not.toBeOnTheScreen();
    });

    it('encerrar pede confirmação; cancelar não encerra', async () => {
        const user = userEvent.setup();
        const api = links({ list: jest.fn(async () => LINKS) });
        await render(<LinksScreen api={api} onDone={jest.fn()} />);

        await user.press(await screen.findByRole('button', { name: 'Encerrar vínculo com Paula' }));
        expect(
            screen.getByText('Paula vai perder o acesso aos seus dados na hora. Encerrar mesmo?'),
        ).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Cancelar' }));
        expect(api.end).not.toHaveBeenCalled();

        await user.press(screen.getByRole('button', { name: 'Encerrar vínculo com Paula' }));
        await user.press(screen.getByRole('button', { name: 'Confirmar encerramento' }));
        expect(api.end).toHaveBeenCalledWith('l1');
    });
});

describe('link do convite', () => {
    it('extrai o token só de links do convite do FitHub', () => {
        expect(tokenFromUrl(`fithub://convite/${TOKEN}`)).toBe(TOKEN);
        expect(tokenFromUrl(`fithub://convite/${TOKEN}?origem=email`)).toBe(TOKEN);
        expect(tokenFromUrl(`https://exemplo.com/convite/${TOKEN}`)).toBeUndefined();
        // Prefixo estranho do mesmo tamanho do fithub://convite/: só o esquema do app abre o aceite.
        expect(tokenFromUrl(`https://evil.app/${TOKEN}`)).toBeUndefined();
        expect(tokenFromUrl('fithub://convite/curto')).toBeUndefined();
        expect(tokenFromUrl(null)).toBeUndefined();
    });
});
