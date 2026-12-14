import { act, render, screen, userEvent, waitFor, within } from '@testing-library/react-native';

import { ApiProblemError, OfflineError, type ClientProfile, type HealthProfile } from '../../lib/api';
import { Text } from 'react-native';

import { colors } from '@fithub/design-tokens';
import { ClientArea } from './ClientArea';
import type { ProgressApi } from '../progress/progressApi';
import type { ProfileApi } from './profileApi';
import { ProfileFormScreen } from './ProfileFormScreen';

// A área usa a sessão só para montar a API real; aqui a API é injetada.
jest.mock('../auth/SessionProvider', () => ({ useSession: () => ({ apiFetch: jest.fn() }) }));
jest.mock('expo-secure-store', () => ({ __esModule: true }));
jest.mock('expo-auth-session', () => ({ __esModule: true }));

// Telas inteiras no Jest: com os testes em paralelo, o primeiro render passa dos 5 s padrão.
jest.setTimeout(20_000);

const PROFILE: ClientProfile = {
    name: 'Ana Cliente',
    birthDate: '1990-11-24',
    age: 35,
    gender: 'FEMALE',
    heightCm: 165,
    goal: 'HEALTH',
};

const TODAY = new Date(2026, 10, 23);

/** A saudação da aba Hoje (DEV-0197), pelo período do dia e o primeiro nome. */
const GREETING = /^(Bom dia|Boa tarde|Boa noite), Ana$/;

/** Nenhum link aberto pelo sistema. */
const NO_LINK = { getInitialURL: async () => null, addEventListener: () => ({ remove: () => undefined }) };

/** Títulos das pilhas montadas: no Jest, o cabeçalho nativo das abas (DEV-0196) guarda o título como propriedade. */
function headerTitles(): string[] {
    return [...JSON.stringify(screen.toJSON()).matchAll(/"title":"((?:[^"\\]|\\.)*)"/g)].map(
        ([, title]) => JSON.parse(`"${title}"`) as string,
    );
}

/** A seção do Treino escolhida nas abas do topo (DEV-0249). */
async function selectedSection(name: string) {
    return screen.findByRole('tab', { name, selected: true });
}

/** Abre a aba pelo nome que o leitor de tela anuncia ("Perfil, aba 5 de 5"). */
async function openTab(user: ReturnType<typeof userEvent.setup>, label: string, position: number) {
    await user.press(await screen.findByRole('button', { name: `${label}, aba ${position} de 5` }));
}

const TERMS_TEXT = 'Ao salvar, você autoriza o FitHub a guardar as condições de saúde.';

function fakeApi(overrides: Partial<ProfileApi> = {}): ProfileApi & { saved: unknown[] } {
    const saved: unknown[] = [];
    return {
        saved,
        fetchProfile: jest.fn(async () => null),
        saveProfile: jest.fn(async (body) => {
            saved.push(body);
            return { ...PROFILE, ...body, age: 35 };
        }),
        fetchHealth: jest.fn(async () => null),
        saveHealth: jest.fn(async (body) => {
            saved.push(body);
            return {
                conditions: body.conditions ?? [],
                notes: body.notes ?? null,
                updatedAt: '2026-11-23T12:00:00Z',
            };
        }),
        fetchHealthTerms: jest.fn(async () => ({
            termsVersion: 'v1',
            termsText: TERMS_TEXT,
            accepted: true,
        })),
        ...overrides,
    };
}

async function fillProfile(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText('Nome'), 'Ana Cliente');
    await user.type(screen.getByLabelText('Data de nascimento'), '24/11/1990');
    await user.press(screen.getByRole('checkbox', { name: 'Feminino' }));
    await user.type(screen.getByLabelText('Altura (cm)'), '165');
    await user.press(screen.getByRole('checkbox', { name: 'Saúde' }));
}

function renderForm(api: ProfileApi, onSaved = jest.fn()): Promise<unknown> {
    return render(<ProfileFormScreen api={api} today={TODAY} onSaved={onSaved} />);
}

describe('ClientArea', () => {
    it('cliente sem perfil vai para o cadastro; com perfil, para a aba Hoje com a saudação', async () => {
        await render(<ClientArea api={fakeApi()} linkSource={NO_LINK} />);
        expect(await screen.findByText('Seu perfil')).toBeOnTheScreen();

        await render(
            <ClientArea api={fakeApi({ fetchProfile: jest.fn(async () => PROFILE) })} linkSource={NO_LINK} />,
        );
        expect(await screen.findByText(GREETING)).toBeOnTheScreen();
    });

    it('cadastra o perfil e vai para a tela inicial', async () => {
        const user = userEvent.setup();
        const api = fakeApi();
        await render(<ClientArea api={api} linkSource={NO_LINK} />);
        await screen.findByText('Seu perfil');

        await fillProfile(user);
        await user.press(screen.getByRole('button', { name: 'Salvar perfil' }));

        expect(await screen.findByText(GREETING)).toBeOnTheScreen();
        expect(api.saved[0]).toEqual({
            name: 'Ana Cliente',
            birthDate: '1990-11-24',
            gender: 'FEMALE',
            heightCm: 165,
            goal: 'HEALTH',
        });
    });

    it('o Perfil mostra o cartão "Seu plano" com o plano lido do client-service (DEV-0237)', async () => {
        const user = userEvent.setup();
        const planApi = {
            fetchEntitlement: jest.fn(async () => ({
                plan: 'PLUS' as const,
                reason: 'LINKED' as const,
                linkedUntil: '2027-02-28',
            })),
        };
        await render(
            <ClientArea
                api={fakeApi({ fetchProfile: jest.fn(async () => PROFILE) })}
                planApi={planApi}
                linkSource={NO_LINK}
            />,
        );

        await openTab(user, 'Perfil', 5);

        expect(await screen.findByText('Plus, pelo seu acompanhamento')).toBeOnTheScreen();
        expect(screen.getByText('Pago pelo seu profissional, até 28/02/2027.')).toBeOnTheScreen();
        // Lido uma vez para todas as abas.
        expect(planApi.fetchEntitlement).toHaveBeenCalledTimes(1);
    });

    describe('ícone do app (DEV-0349)', () => {
        function iconPlatform(start: 'main' | 'dark' | 'mono') {
            let icon = start;
            return {
                current: jest.fn(async () => icon),
                change: jest.fn(async (next: typeof icon) => {
                    icon = next;
                    return icon;
                }),
            };
        }

        it('com o Plus, o Perfil mostra a escolha do ícone, e o ícone escolhido fica ao abrir', async () => {
            const user = userEvent.setup();
            const platform = iconPlatform('mono');
            await render(
                <ClientArea
                    api={fakeApi({ fetchProfile: jest.fn(async () => PROFILE) })}
                    planApi={{
                        fetchEntitlement: jest.fn(async () => ({
                            plan: 'PLUS' as const,
                            reason: 'PAID' as const,
                            linkedUntil: null,
                        })),
                    }}
                    appIconPlatform={platform}
                    linkSource={NO_LINK}
                />,
            );

            await openTab(user, 'Perfil', 5);

            expect(await screen.findByRole('radio', { name: 'Preto e branco' })).toBeChecked();
            expect(platform.change).not.toHaveBeenCalled();
        });

        it('sem o Plus, o ícone alternativo volta para a principal ao abrir o app, sem passar pelo Perfil', async () => {
            const platform = iconPlatform('dark');
            await render(
                <ClientArea
                    api={fakeApi({ fetchProfile: jest.fn(async () => PROFILE) })}
                    planApi={{
                        fetchEntitlement: jest.fn(async () => ({ plan: 'FREE' as const, linkedUntil: null })),
                    }}
                    appIconPlatform={platform}
                    linkSource={NO_LINK}
                />,
            );

            expect(await screen.findByText(GREETING)).toBeOnTheScreen();
            await waitFor(() => expect(platform.change).toHaveBeenCalledWith('main'));
        });
    });

    it('edita o perfil começando pelo que já foi cadastrado', async () => {
        const user = userEvent.setup();
        await render(
            <ClientArea api={fakeApi({ fetchProfile: jest.fn(async () => PROFILE) })} linkSource={NO_LINK} />,
        );

        await openTab(user, 'Perfil', 5);
        // O topo do Perfil tem as iniciais, a idade e o objetivo, e excluir a conta fica no fim, na cor de perigo (DEV-0200).
        expect(await screen.findByLabelText('Ana Cliente, 35 anos, Saúde')).toBeOnTheScreen();
        expect(screen.getByText('Excluir minha conta')).toHaveStyle({ color: colors.danger });
        expect(screen.getByText('Editar perfil')).toHaveStyle({ color: colors.text });
        await user.press(await screen.findByRole('button', { name: 'Editar perfil' }));

        expect(await screen.findByLabelText('Nome')).toHaveDisplayValue('Ana Cliente');
        expect(screen.getByLabelText('Data de nascimento')).toHaveDisplayValue('24/11/1990');
        expect(screen.getByRole('checkbox', { name: 'Feminino' })).toBeChecked();
    });

    it('sem conexão ao abrir, avisa e deixa tentar de novo', async () => {
        const user = userEvent.setup();
        const fetchProfile = jest
            .fn<Promise<ClientProfile | null>, []>()
            .mockRejectedValueOnce(new OfflineError())
            .mockResolvedValueOnce(PROFILE);
        await render(<ClientArea api={fakeApi({ fetchProfile })} linkSource={NO_LINK} />);

        expect(await screen.findByRole('alert')).toHaveTextContent(/Sem conexão com o FitHub/);
        await user.press(screen.getByRole('button', { name: 'Tentar de novo' }));

        expect(await screen.findByText(GREETING)).toBeOnTheScreen();
    });
});

describe('ProfileFormScreen', () => {
    it('valida no aparelho com as regras da API antes de enviar', async () => {
        const user = userEvent.setup();
        const api = fakeApi();
        await renderForm(api);

        await user.type(screen.getByLabelText('Data de nascimento'), '24/11/2010');
        await user.type(screen.getByLabelText('Altura (cm)'), '300');
        await user.press(screen.getByRole('button', { name: 'Salvar perfil' }));

        expect(screen.getByText('Informe seu nome (até 200 caracteres).')).toBeOnTheScreen();
        expect(screen.getByText('No momento o FitHub é só para maiores de 18 anos.')).toBeOnTheScreen();
        expect(screen.getByText('Altura em centímetros, de 100 a 250.')).toBeOnTheScreen();
        expect(screen.getByText('Informe o gênero (ou prefira não informar).')).toBeOnTheScreen();
        expect(api.saveProfile).not.toHaveBeenCalled();
    });

    it('erro da API aparece no campo sem perder o que foi digitado', async () => {
        const user = userEvent.setup();
        const api = fakeApi({
            saveProfile: jest.fn(async () => {
                throw new ApiProblemError(400, 'Um ou mais campos são inválidos.', {
                    heightCm: 'Altura recusada.',
                });
            }),
        });
        await renderForm(api);

        await fillProfile(user);
        await user.press(screen.getByRole('button', { name: 'Salvar perfil' }));

        expect(await screen.findByText('Altura recusada.')).toBeOnTheScreen();
        // No campo, não no aviso geral: a pessoa vê o que corrigir onde digitou.
        expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
        expect(screen.getByLabelText('Nome')).toHaveDisplayValue('Ana Cliente');
        expect(screen.getByLabelText('Altura (cm)')).toHaveDisplayValue('165');
    });

    it('sem conexão ao salvar, avisa e mantém o que foi digitado', async () => {
        const user = userEvent.setup();
        await renderForm(fakeApi({ saveProfile: jest.fn(async () => Promise.reject(new OfflineError())) }));

        await fillProfile(user);
        await user.press(screen.getByRole('button', { name: 'Salvar perfil' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(/Sem conexão com o FitHub/);
        expect(screen.getByLabelText('Data de nascimento')).toHaveDisplayValue('24/11/1990');
    });

    it('não envia duas vezes enquanto o primeiro envio não termina', async () => {
        const user = userEvent.setup();
        let release!: (profile: ClientProfile) => void;
        const saveProfile = jest.fn(() => new Promise<ClientProfile>((resolve) => (release = resolve)));
        await renderForm(fakeApi({ saveProfile }));

        await fillProfile(user);
        await user.press(screen.getByRole('button', { name: 'Salvar perfil' }));
        await user.press(screen.getByRole('button', { name: 'Salvando…' }));

        expect(saveProfile).toHaveBeenCalledTimes(1);
        await act(async () => release(PROFILE));
    });
});

describe('HealthFormScreen', () => {
    it('na primeira vez mostra o termo com a caixa desmarcada e só envia com ela marcada (DEV-0179)', async () => {
        const user = userEvent.setup();
        const api = fakeApi({
            fetchProfile: jest.fn(async () => PROFILE),
            fetchHealthTerms: jest.fn(async () => ({
                termsVersion: 'v1',
                termsText: TERMS_TEXT,
                accepted: false,
            })),
        });
        await render(<ClientArea api={api} linkSource={NO_LINK} />);
        await openTab(user, 'Perfil', 5);
        await user.press(await screen.findByRole('button', { name: 'Perfil de saúde' }));

        expect(await screen.findByText(TERMS_TEXT)).toBeOnTheScreen();
        const consent = screen.getByRole('checkbox', { name: 'Li e aceito o termo do perfil de saúde' });
        expect(consent).not.toBeChecked();

        await user.press(screen.getByRole('button', { name: 'Salvar saúde' }));
        expect(screen.getByText('Para salvar, aceite o termo do perfil de saúde.')).toBeOnTheScreen();
        expect(api.saveHealth).not.toHaveBeenCalled();

        await user.press(consent);
        await user.press(screen.getByRole('button', { name: 'Salvar saúde' }));

        expect(await screen.findByText('Perfil de saúde salvo.')).toBeOnTheScreen();
        expect(api.saved[0]).toEqual({ conditions: [], consent: true, termsVersion: 'v1' });
        expect(screen.queryByText(TERMS_TEXT)).not.toBeOnTheScreen();
    });

    it('com o termo trocado enquanto a tela estava aberta, mostra o erro e volta a pedir o aceite', async () => {
        const user = userEvent.setup();
        const fetchHealthTerms = jest
            .fn()
            .mockResolvedValueOnce({ termsVersion: 'v1', termsText: TERMS_TEXT, accepted: true })
            .mockResolvedValue({
                termsVersion: 'v2',
                termsText: 'Termo novo do perfil de saúde.',
                accepted: false,
            });
        const api = fakeApi({
            fetchProfile: jest.fn(async () => PROFILE),
            fetchHealthTerms,
            saveHealth: jest.fn(async () => {
                throw new ApiProblemError(400, 'Um ou mais campos são inválidos.', {
                    consent: 'Para salvar o perfil de saúde, aceite o termo do perfil de saúde.',
                });
            }),
        });
        await render(<ClientArea api={api} linkSource={NO_LINK} />);
        await openTab(user, 'Perfil', 5);
        await user.press(await screen.findByRole('button', { name: 'Perfil de saúde' }));

        await user.press(await screen.findByRole('button', { name: 'Salvar saúde' }));

        expect(
            await screen.findByText('Para salvar o perfil de saúde, aceite o termo do perfil de saúde.'),
        ).toBeOnTheScreen();
        expect(await screen.findByText('Termo novo do perfil de saúde.')).toBeOnTheScreen();
        expect(
            screen.getByRole('checkbox', { name: 'Li e aceito o termo do perfil de saúde' }),
        ).not.toBeChecked();
    });

    it.each([
        ['o termo mudou (TERMS_OUTDATED)', 'TERMS_OUTDATED', true],
        ['sem reason (servidor de antes dele)', undefined, true],
        ['o perfil ainda não existe (PROFILE_REQUIRED)', 'PROFILE_REQUIRED', false],
    ])(
        'no 409 em que %s, a tela decide se volta a pedir o aceite (DEV-0346)',
        async (_title, reason, asksAgain) => {
            const user = userEvent.setup();
            const fetchHealthTerms = jest
                .fn()
                .mockResolvedValueOnce({ termsVersion: 'v1', termsText: TERMS_TEXT, accepted: true })
                .mockResolvedValue({
                    termsVersion: 'v2',
                    termsText: 'Termo novo do perfil de saúde.',
                    accepted: false,
                });
            const api = fakeApi({
                fetchProfile: jest.fn(async () => PROFILE),
                fetchHealthTerms,
                saveHealth: jest.fn(async () => {
                    throw new ApiProblemError(
                        409,
                        'Não foi possível salvar agora.',
                        {},
                        reason ? { reason } : {},
                    );
                }),
            });
            await render(<ClientArea api={api} linkSource={NO_LINK} />);
            await openTab(user, 'Perfil', 5);
            await user.press(await screen.findByRole('button', { name: 'Perfil de saúde' }));

            await user.press(await screen.findByRole('button', { name: 'Salvar saúde' }));

            expect(await screen.findByText('Não foi possível salvar agora.')).toBeOnTheScreen();
            if (asksAgain) {
                expect(await screen.findByText('Termo novo do perfil de saúde.')).toBeOnTheScreen();
            } else {
                expect(screen.queryByText('Termo novo do perfil de saúde.')).not.toBeOnTheScreen();
            }
            expect(fetchHealthTerms).toHaveBeenCalledTimes(asksAgain ? 2 : 1);
        },
    );

    it('com o termo já aceito não mostra o termo nem manda o aceite', async () => {
        const user = userEvent.setup();
        const api = fakeApi({ fetchProfile: jest.fn(async () => PROFILE) });
        await render(<ClientArea api={api} linkSource={NO_LINK} />);
        await openTab(user, 'Perfil', 5);
        await user.press(await screen.findByRole('button', { name: 'Perfil de saúde' }));

        await user.press(await screen.findByRole('button', { name: 'Salvar saúde' }));

        expect(await screen.findByText('Perfil de saúde salvo.')).toBeOnTheScreen();
        expect(screen.queryByText(TERMS_TEXT)).not.toBeOnTheScreen();
        expect(api.saved[0]).toEqual({ conditions: [] });
    });

    it('mostra a saúde cadastrada e salva as condições e as observações', async () => {
        const user = userEvent.setup();
        const health: HealthProfile = {
            conditions: ['DIABETES'],
            notes: 'joelho',
            updatedAt: '2026-11-22T10:00:00Z',
        };
        const api = fakeApi({
            fetchProfile: jest.fn(async () => PROFILE),
            fetchHealth: jest.fn(async () => health),
        });
        await render(<ClientArea api={api} linkSource={NO_LINK} />);

        await openTab(user, 'Perfil', 5);
        await user.press(await screen.findByRole('button', { name: 'Perfil de saúde' }));
        expect(await screen.findByRole('checkbox', { name: 'Diabetes' })).toBeChecked();
        expect(screen.getByLabelText('Observações')).toHaveDisplayValue('joelho');

        await user.press(screen.getByRole('checkbox', { name: 'Hipertensão' }));
        await user.press(screen.getByRole('button', { name: 'Salvar saúde' }));

        expect(await screen.findByText('Perfil de saúde salvo.')).toBeOnTheScreen();
        expect(api.saved[0]).toEqual({ conditions: ['DIABETES', 'HYPERTENSION'], notes: 'joelho' });
    });

    it('observações acima de 1000 caracteres são recusadas antes de enviar', async () => {
        const user = userEvent.setup();
        const api = fakeApi({ fetchProfile: jest.fn(async () => PROFILE) });
        await render(<ClientArea api={api} linkSource={NO_LINK} />);
        await openTab(user, 'Perfil', 5);
        await user.press(await screen.findByRole('button', { name: 'Perfil de saúde' }));

        await act(async () => {
            screen.getByLabelText('Observações').props.onChangeText('a'.repeat(1001));
        });
        await user.press(screen.getByRole('button', { name: 'Salvar saúde' }));

        expect(screen.getByText('O texto livre pode ter até 1000 caracteres.')).toBeOnTheScreen();
        expect(api.saveHealth).not.toHaveBeenCalled();
    });

    it('abre a minha evolução e vai dela para os recordes', async () => {
        const user = userEvent.setup();
        const progressApi: ProgressApi = {
            training: jest.fn(async () => ({
                adherence: { done: 1, expected: 2, percent: 50, weeks: [] },
                exercises: [],
            })),
            diet: jest.fn(async () => ({})),
            body: jest.fn(async () => ({})),
        };
        await render(
            <ClientArea
                api={fakeApi({ fetchProfile: jest.fn(async () => PROFILE) })}
                linkSource={NO_LINK}
                progressApi={progressApi}
                historyApi={{
                    history: jest.fn(),
                    records: jest.fn(async () => []),
                    addRecord: jest.fn(),
                    searchExercises: jest.fn(),
                }}
            />,
        );

        // DEV-0250: a Evolução abre na seção Treino, sem a tela de botões.
        await openTab(user, 'Evolução', 4);
        expect(await screen.findByText('Aderência: 1 de 2 treinos esperados (50%)')).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Ver recordes' }));
        // O atalho troca para a aba Treino, nos recordes.
        expect(await screen.findByRole('button', { name: 'Lançar recorde' })).toBeOnTheScreen();
        expect(await selectedSection('Recordes')).toBeOnTheScreen();
    });
});

describe('abas (DEV-0196)', () => {
    const withProfile = () => fakeApi({ fetchProfile: jest.fn(async () => PROFILE) });
    const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
    const linksApi = () => ({
        lookup: jest.fn(async () => ({
            professionalName: 'Paula Personal',
            termsVersion: 'v1',
            sharedData: [],
        })),
        accept: jest.fn(),
        list: jest.fn(async () => []),
        end: jest.fn(),
    });

    it('as cinco abas na ordem do guia, abrindo em Hoje com a saudação e o aviso de serviço', async () => {
        await render(
            <ClientArea
                api={withProfile()}
                linkSource={NO_LINK}
                statusBanner={<Text>FitHub fora do ar</Text>}
            />,
        );

        const tabs = ['Hoje', 'Treino', 'Dieta', 'Evolução', 'Perfil'];
        for (const [index, label] of tabs.entries()) {
            expect(
                await screen.findByRole('button', { name: `${label}, aba ${index + 1} de 5` }),
            ).toBeOnTheScreen();
        }
        expect(screen.getByText(GREETING)).toBeOnTheScreen();
        expect(screen.getByText('FitHub fora do ar')).toBeOnTheScreen();
        await waitFor(() => expect(headerTitles()).toContain('Hoje'));
    });

    it('a aba ativa tem o rótulo no destaque como texto; as outras, no apoio', async () => {
        await render(<ClientArea api={withProfile()} linkSource={NO_LINK} />);

        expect(await screen.findByText('Hoje', { includeHiddenElements: true })).toHaveStyle({
            color: colors.accentText,
        });
        expect(screen.getByText('Perfil', { includeHiddenElements: true })).toHaveStyle({
            color: colors.textSecondary,
        });
    });

    it('cada aba abre as próprias telas: Treino, Evolução e Perfil, com o "Sair" no fim do Perfil', async () => {
        const user = userEvent.setup();
        const onSignOut = jest.fn();
        await render(<ClientArea api={withProfile()} linkSource={NO_LINK} onSignOut={onSignOut} />);

        await openTab(user, 'Treino', 2);
        // DEV-0249: o Treino abre nas seções em abas, na primeira; a tela de botões saiu.
        expect(await selectedSection('Hoje')).toBeOnTheScreen();
        for (const item of ['Minha ficha', 'Histórico', 'Recordes']) {
            expect(screen.getByRole('tab', { name: item, selected: false })).toBeOnTheScreen();
        }
        expect(screen.queryByRole('button', { name: 'Treino de hoje' })).not.toBeOnTheScreen();
        await openTab(user, 'Evolução', 4);
        // DEV-0250: a Evolução abre nas seções em abas, no Treino; a avaliação e as fotos ficam na aba Corpo.
        expect(await screen.findByRole('tab', { name: 'Treino', selected: true })).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Minha evolução' })).not.toBeOnTheScreen();
        await user.press(screen.getByRole('tab', { name: 'Corpo' }));
        for (const item of ['Avaliação online', 'Comparar fotos']) {
            expect(await screen.findByRole('button', { name: item })).toBeOnTheScreen();
        }
        await openTab(user, 'Perfil', 5);
        for (const item of [
            'Editar perfil',
            'Perfil de saúde',
            'Meus vínculos',
            'Aceitar convite',
            'Baixar meus dados',
            'Excluir minha conta',
        ]) {
            expect(await screen.findByRole('button', { name: item })).toBeOnTheScreen();
        }
        await user.press(screen.getByRole('button', { name: 'Sair' }));
        expect(onSignOut).toHaveBeenCalledTimes(1);
    });

    // DEV-0249: a seção escolhida no Treino fica enquanto a sessão estiver aberta, e o cabeçalho continua "Treino".
    it('o Treino lembra a última seção ao sair da aba e voltar, com o título "Treino" no cabeçalho', async () => {
        const user = userEvent.setup();
        await render(<ClientArea api={withProfile()} linkSource={NO_LINK} />);

        await openTab(user, 'Treino', 2);
        await user.press(await screen.findByRole('tab', { name: 'Recordes' }));
        expect(await selectedSection('Recordes')).toBeOnTheScreen();
        await openTab(user, 'Perfil', 5);
        await openTab(user, 'Treino', 2);

        expect(await selectedSection('Recordes')).toBeOnTheScreen();
        expect(headerTitles()).toContain('Treino');
        expect(headerTitles()).not.toContain('Recordes');
    });

    // DEV-0250: a Evolução lembra a seção ao sair da aba e voltar, com o título "Evolução" no cabeçalho.
    it('a Evolução lembra a última seção ao sair da aba e voltar', async () => {
        const user = userEvent.setup();
        await render(<ClientArea api={withProfile()} linkSource={NO_LINK} />);

        await openTab(user, 'Evolução', 4);
        await user.press(await screen.findByRole('tab', { name: 'Dieta' }));
        expect(await screen.findByRole('tab', { name: 'Dieta', selected: true })).toBeOnTheScreen();
        await openTab(user, 'Perfil', 5);
        await openTab(user, 'Evolução', 4);

        expect(await screen.findByRole('tab', { name: 'Dieta', selected: true })).toBeOnTheScreen();
        expect(headerTitles()).toContain('Evolução');
        expect(headerTitles()).not.toContain('Minha evolução');
    });

    // DEV-0339: a área "Saúde" em construção fica no Perfil, só com as áreas em construção ligadas.
    describe('área "Saúde" em construção (DEV-0339)', () => {
        const original = process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES;
        afterEach(() => {
            if (original === undefined) delete process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES;
            else process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = original;
        });

        // DEV-0324: o painel de saúde é a seção "Saúde" da Evolução, atrás da mesma configuração; o aviso "Em construção"
        // do Perfil saiu.
        const healthPanelApi = () => ({
            summary: jest.fn(async () => ({
                period: 'week' as const,
                grouping: 'DAY' as const,
                alerts: [],
                lastSyncedAt: '2026-12-13T12:00:00Z',
                totals: [{ from: '2026-12-13', to: '2026-12-13', steps: 4321 }],
                averages: { steps: 4321 },
            })),
            nutrition: jest.fn(async () => ({ days: [] })),
        });

        it('com a configuração ligada, a Evolução ganha a seção "Saúde", no fim, com o painel', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'true';
            const user = userEvent.setup();
            const panel = healthPanelApi();
            await render(<ClientArea api={withProfile()} linkSource={NO_LINK} healthPanelApi={panel} />);

            await openTab(user, 'Evolução', 4);
            await screen.findByRole('tab', { name: 'Treino', selected: true });
            const tabs = screen.getAllByRole('tab').map((tab) => within(tab).getByText(/./).props.children);
            expect(tabs).toEqual(['Treino', 'Dieta', 'Corpo', 'Saúde']);
            await user.press(screen.getByRole('tab', { name: 'Saúde' }));

            expect(await screen.findByRole('header', { name: 'Passos por dia' })).toBeOnTheScreen();
            expect(screen.getByRole('header', { name: 'Cruzando com o FitHub' })).toBeOnTheScreen();
            expect(screen.getByRole('header', { name: 'Quem vê' })).toBeOnTheScreen();
            expect(panel.summary).toHaveBeenCalledWith('week');
            expect(headerTitles()).toContain('Evolução');
            // O aviso "Em construção" do Perfil saiu: o painel está na Evolução.
            await openTab(user, 'Perfil', 5);
            expect(await screen.findByRole('button', { name: 'Conectar app de saúde' })).toBeOnTheScreen();
            expect(screen.queryByRole('button', { name: 'Saúde, Em construção' })).not.toBeOnTheScreen();
        });

        it('com a configuração desligada, a Evolução não tem a seção "Saúde" nem o Perfil as telas de saúde', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'false';
            const user = userEvent.setup();
            const panel = healthPanelApi();
            await render(<ClientArea api={withProfile()} linkSource={NO_LINK} healthPanelApi={panel} />);

            await openTab(user, 'Evolução', 4);
            expect(await screen.findByRole('tab', { name: 'Corpo' })).toBeOnTheScreen();
            expect(screen.queryByRole('tab', { name: 'Saúde' })).not.toBeOnTheScreen();
            expect(panel.summary).not.toHaveBeenCalled();
            await openTab(user, 'Perfil', 5);

            expect(await screen.findByRole('button', { name: 'Perfil de saúde' })).toBeOnTheScreen();
            expect(screen.queryByText('Em construção')).not.toBeOnTheScreen();
            expect(
                screen.queryByRole('button', { name: 'Quem vê seus dados de saúde' }),
            ).not.toBeOnTheScreen();
        });

        // DEV-0337: os aceites dos dados de saúde abrem pelo Perfil e pelo bloco "Quem vê" do painel de saúde (DEV-0324).
        const healthConsentsApi = () => ({
            consents: jest.fn(async () => ({
                termsVersion: 'v1',
                termsText: 'Termo dos dados de saúde.',
                consents: [
                    {
                        linkId: 'link-1',
                        professionalId: 'prof-1',
                        professionalType: 'PERSONAL_TRAINER' as const,
                        granted: false,
                    },
                ],
            })),
            links: jest.fn(async () => [
                {
                    id: 'link-1',
                    professionalName: 'Paula Personal',
                    professionalType: 'PERSONAL_TRAINER' as const,
                },
            ]),
            change: jest.fn(),
        });

        it('com a configuração ligada, o Perfil abre "Quem vê seus dados de saúde"', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'true';
            const user = userEvent.setup();
            await render(
                <ClientArea
                    api={withProfile()}
                    linkSource={NO_LINK}
                    healthConsentsApi={healthConsentsApi()}
                />,
            );

            await openTab(user, 'Perfil', 5);
            await user.press(await screen.findByRole('button', { name: 'Quem vê seus dados de saúde' }));

            expect(await screen.findByRole('header', { name: 'Paula Personal' })).toBeOnTheScreen();
            expect(screen.getByRole('button', { name: 'Compartilhar com Paula Personal' })).toBeOnTheScreen();
            await waitFor(() => expect(headerTitles()).toContain('Quem vê seus dados de saúde'));
        });

        it('o "Escolher quem vê" do painel de saúde abre os aceites no Perfil', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'true';
            const user = userEvent.setup();
            await render(
                <ClientArea
                    api={withProfile()}
                    linkSource={NO_LINK}
                    healthConsentsApi={healthConsentsApi()}
                    healthPanelApi={healthPanelApi()}
                />,
            );

            await openTab(user, 'Evolução', 4);
            await user.press(await screen.findByRole('tab', { name: 'Saúde' }));
            // O bloco "Quem vê" lista o profissional com o aceite antes de levar à tela.
            expect(await screen.findByText('desligado')).toBeOnTheScreen();
            await user.press(screen.getByRole('button', { name: 'Escolher quem vê' }));

            expect(await screen.findByRole('header', { name: 'Paula Personal' })).toBeOnTheScreen();
            await waitFor(() => expect(headerTitles()).toContain('Quem vê seus dados de saúde'));
        });

        it('o "Conectar app de saúde" do painel sem dados abre a tela de conexão no Perfil', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'true';
            const user = userEvent.setup();
            const panel = {
                ...healthPanelApi(),
                summary: jest.fn(async () => ({ period: 'week' as const, alerts: [], totals: [] })),
            };
            await render(
                <ClientArea
                    api={withProfile()}
                    linkSource={NO_LINK}
                    healthPlatform={healthPlatform()}
                    healthPanelApi={panel}
                />,
            );

            await openTab(user, 'Evolução', 4);
            await user.press(await screen.findByRole('tab', { name: 'Saúde' }));
            await user.press(await screen.findByRole('button', { name: 'Conectar app de saúde' }));

            expect(await screen.findByRole('button', { name: 'Conectar ao Apple Saúde' })).toBeOnTheScreen();
        });

        // DEV-0321: "Conectar app de saúde" fica no Perfil, atrás da mesma configuração, com a sincronização (DEV-0322).
        const healthPlatform = () => ({
            name: 'Apple Saúde',
            reportsDenial: false,
            status: jest.fn(async () => 'notConnected' as const),
            requestPermission: jest.fn(async () => 'connected' as const),
            openSettings: jest.fn(async () => undefined),
            read: jest.fn(async () => ({ daily: [], sleep: [], workouts: [] })),
        });

        it('com a configuração ligada, o Perfil abre "Conectar app de saúde", que leva a "Quem vê"', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'true';
            const user = userEvent.setup();
            await render(
                <ClientArea
                    api={withProfile()}
                    linkSource={NO_LINK}
                    healthConsentsApi={healthConsentsApi()}
                    healthPlatform={healthPlatform()}
                />,
            );

            await openTab(user, 'Perfil', 5);
            await user.press(await screen.findByRole('button', { name: 'Conectar app de saúde' }));

            expect(await screen.findByRole('button', { name: 'Conectar ao Apple Saúde' })).toBeOnTheScreen();
            await waitFor(() => expect(headerTitles()).toContain('Conectar app de saúde'));
            await user.press(screen.getByRole('button', { name: 'Escolher quem vê' }));
            expect(await screen.findByRole('header', { name: 'Paula Personal' })).toBeOnTheScreen();
        });

        // DEV-0322: a sincronização roda ao abrir a área do cliente, atrás da mesma configuração.
        const healthSync = () => {
            const state = { syncing: false };
            return {
                state: () => state,
                subscribe: () => () => undefined,
                load: jest.fn(async () => undefined),
                syncIfDue: jest.fn(async () => undefined),
                syncNow: jest.fn(async () => undefined),
            };
        };

        it('com a configuração ligada, a área do cliente sincroniza os dados de saúde ao abrir', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'true';
            const sync = healthSync();
            await render(
                <ClientArea
                    api={withProfile()}
                    linkSource={NO_LINK}
                    healthPlatform={healthPlatform()}
                    healthSync={sync}
                />,
            );

            expect(await screen.findByText(GREETING)).toBeOnTheScreen();
            expect(sync.syncIfDue).toHaveBeenCalledTimes(1);
        });

        it('com a configuração desligada, a área do cliente não sincroniza', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'false';
            const sync = healthSync();
            await render(
                <ClientArea
                    api={withProfile()}
                    linkSource={NO_LINK}
                    healthPlatform={healthPlatform()}
                    healthSync={sync}
                />,
            );

            expect(await screen.findByText(GREETING)).toBeOnTheScreen();
            expect(sync.syncIfDue).not.toHaveBeenCalled();
            expect(sync.load).not.toHaveBeenCalled();
        });

        // DEV-0323: o cartão "Seu dia" entra no Hoje atrás da mesma configuração; sem conexão, o convite leva à tela dela.
        it('com a configuração ligada, o Hoje convida a conectar o app de saúde e leva à tela de conexão', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'true';
            const user = userEvent.setup();
            await render(
                <ClientArea
                    api={withProfile()}
                    linkSource={NO_LINK}
                    healthPlatform={healthPlatform()}
                    healthSync={healthSync()}
                />,
            );

            await user.press(
                await screen.findByRole('button', { name: /^Conectar app de saúde, Veja aqui/ }),
            );

            expect(await screen.findByRole('button', { name: 'Conectar ao Apple Saúde' })).toBeOnTheScreen();
            await waitFor(() => expect(headerTitles()).toContain('Conectar app de saúde'));
        });

        it('com a configuração ligada e o app conectado, o Hoje mostra "Seu dia" com o resumo do health-service', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'true';
            const healthWeek = jest.fn(async () => ({
                totals: [{ from: '2026-12-13', to: '2026-12-13', steps: 4321 }],
                alerts: [],
            }));
            await render(
                <ClientArea
                    api={withProfile()}
                    linkSource={NO_LINK}
                    healthPlatform={{
                        ...healthPlatform(),
                        status: jest.fn(async () => 'connected' as const),
                    }}
                    healthSync={healthSync()}
                    healthWeek={healthWeek}
                />,
            );

            expect(await screen.findByRole('header', { name: 'Seu dia' })).toBeOnTheScreen();
            expect(await screen.findByLabelText('Passos, 4.321')).toBeOnTheScreen();
        });

        it('com a configuração desligada, o Hoje não mostra "Seu dia" nem consulta o app de saúde', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'false';
            const platform = healthPlatform();
            await render(<ClientArea api={withProfile()} linkSource={NO_LINK} healthPlatform={platform} />);

            expect(await screen.findByText(GREETING)).toBeOnTheScreen();
            expect(platform.status).not.toHaveBeenCalled();
            expect(screen.queryByRole('button', { name: /^Conectar app de saúde/ })).not.toBeOnTheScreen();
            expect(screen.queryByRole('header', { name: 'Seu dia' })).not.toBeOnTheScreen();
        });

        it('com a configuração desligada, o Perfil não mostra "Conectar app de saúde"', async () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'false';
            const user = userEvent.setup();
            await render(
                <ClientArea api={withProfile()} linkSource={NO_LINK} healthPlatform={healthPlatform()} />,
            );

            await openTab(user, 'Perfil', 5);

            expect(await screen.findByRole('button', { name: 'Perfil de saúde' })).toBeOnTheScreen();
            expect(screen.queryByRole('button', { name: 'Conectar app de saúde' })).not.toBeOnTheScreen();
        });
    });

    it('nas pilhas, a tela não tem "Voltar" no fim: vale o voltar do sistema', async () => {
        const user = userEvent.setup();
        await render(<ClientArea api={withProfile()} linkSource={NO_LINK} />);

        await openTab(user, 'Perfil', 5);
        await user.press(await screen.findByRole('button', { name: 'Perfil de saúde' }));

        expect(await screen.findByRole('button', { name: 'Salvar saúde' })).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeOnTheScreen();
        await waitFor(() => expect(headerTitles()).toContain('Perfil de saúde'));
    });

    it('o treino do histórico abre como tela da pilha, com o histórico embaixo', async () => {
        const user = userEvent.setup();
        await render(
            <ClientArea
                api={withProfile()}
                linkSource={NO_LINK}
                historyApi={{
                    history: jest.fn(async () => ({
                        items: [
                            {
                                id: 's1',
                                startedAt: '2026-11-20T10:00:00Z',
                                planName: 'Hipertrofia',
                                divisionLetter: 'A',
                                divisionName: 'Peito',
                                setCount: 3,
                            },
                        ],
                        total: 1,
                        page: 0,
                        size: 20,
                    })),
                    records: jest.fn(async () => []),
                    addRecord: jest.fn(),
                    searchExercises: jest.fn(),
                }}
                sessionApi={{
                    view: jest.fn(async () => ({
                        id: 's1',
                        startedAt: '2026-11-20T10:00:00Z',
                        divisionLetter: 'A',
                        divisionName: 'Peito',
                        items: [],
                    })),
                    record: jest.fn(),
                    remove: jest.fn(),
                    feedback: jest.fn(),
                    finish: jest.fn(),
                }}
            />,
        );

        await openTab(user, 'Treino', 2);
        await user.press(await screen.findByRole('tab', { name: 'Histórico' }));
        await user.press(await screen.findByRole('button', { name: /Hipertrofia/ }));

        await waitFor(() => expect(headerTitles()).toContain('Treino A — Peito'));
        // Embaixo, as seções do Treino, ainda no histórico.
        expect(headerTitles()).toContain('Treino');
        expect(
            screen.getByRole('tab', { name: 'Histórico', selected: true, includeHiddenElements: true }),
        ).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Voltar ao histórico' })).not.toBeOnTheScreen();
    });

    const PLAN = {
        planId: 'p1',
        name: 'Hipertrofia',
        nextDivision: 0,
        nextDivisionLetter: 'B',
        divisions: [{ position: 0, name: 'Costas', items: [{ exercise: { id: 'e1', name: 'Remada' } }] }],
    };
    const MEALS = {
        plan: { id: 'm1', meals: [{ position: 0, name: 'Almoço', suggestedTime: '12:30', items: [] }] },
        logs: [],
    };
    const quietApis = {
        historyApi: {
            history: jest.fn(async () => ({ items: [] })),
            records: jest.fn(async () => []),
            addRecord: jest.fn(),
            searchExercises: jest.fn(),
        },
        progressApi: { training: jest.fn(), diet: jest.fn(async () => ({})), body: jest.fn() },
    };

    it('os atalhos da aba Hoje levam ao treino, à sessão iniciada e ao registro da refeição (DEV-0197)', async () => {
        const user = userEvent.setup();
        const start = jest.fn(async (_planId: string, _sessionId: string) => ({ id: 's1' }));
        const view = jest.fn(() => new Promise<never>(() => undefined));
        await render(
            <ClientArea
                api={withProfile()}
                linkSource={NO_LINK}
                workoutsApi={{ activePlans: jest.fn(async () => [PLAN]), start }}
                sessionApi={{
                    view,
                    record: jest.fn(),
                    remove: jest.fn(),
                    feedback: jest.fn(),
                    finish: jest.fn(),
                }}
                mealsApi={{
                    today: jest.fn(async () => MEALS),
                    log: jest.fn(),
                    requestPhotoUpload: jest.fn(),
                    uploadPhoto: jest.fn(),
                    confirmPhoto: jest.fn(),
                }}
                {...quietApis}
            />,
        );

        await user.press(await screen.findByRole('button', { name: 'Ver exercícios' }));
        expect(await selectedSection('Hoje')).toBeOnTheScreen();

        await openTab(user, 'Hoje', 1);
        await user.press(await screen.findByRole('button', { name: 'Começar treino' }));
        // O id da sessão vem do expo-crypto, que no Jest não gera UUID; aqui importa a ficha.
        expect(start.mock.calls[0]?.[0]).toBe('p1');
        // A sessão abriu: é ela que lê o treino iniciado (revisão do PR #401).
        await waitFor(() => expect(view).toHaveBeenCalledWith('s1'));

        await openTab(user, 'Hoje', 1);
        await user.press(await screen.findByRole('button', { name: 'Almoço, 12:30 · próxima' }));
        await waitFor(() => expect(headerTitles()).toContain('Registrar refeição: Almoço'));
        expect(headerTitles()).toContain('Refeições de hoje');
    });

    it('sem ficha nem plano, a aba Hoje convida a montar a ficha ou aceitar um convite (DEV-0197)', async () => {
        const user = userEvent.setup();
        await render(
            <ClientArea
                api={withProfile()}
                linkSource={NO_LINK}
                linksApi={linksApi()}
                workoutsApi={{ activePlans: jest.fn(async () => []), start: jest.fn() }}
                mealsApi={{
                    today: jest.fn(async () => null),
                    log: jest.fn(),
                    requestPhotoUpload: jest.fn(),
                    uploadPhoto: jest.fn(),
                    confirmPhoto: jest.fn(),
                }}
                {...quietApis}
            />,
        );

        await user.press(await screen.findByRole('button', { name: 'Montar minha ficha' }));
        expect(await selectedSection('Minha ficha')).toBeOnTheScreen();

        await openTab(user, 'Hoje', 1);
        await user.press(await screen.findByRole('button', { name: 'Aceitar convite' }));
        await waitFor(() => expect(headerTitles()).toContain('Aceitar convite'));
    });

    it('o cadastro vem antes de tudo, com o "Sair" no fim, e o convite aberto antes dele abre o aceite depois', async () => {
        const user = userEvent.setup();
        const links = linksApi();
        const onSignOut = jest.fn();
        await render(
            <ClientArea
                api={fakeApi()}
                linksApi={links}
                onSignOut={onSignOut}
                linkSource={{
                    getInitialURL: async () => `fithub://convite/${TOKEN}`,
                    addEventListener: () => ({ remove: () => undefined }),
                }}
            />,
        );

        expect(await screen.findByText('Seu perfil')).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Hoje, aba 1 de 5' })).not.toBeOnTheScreen();
        expect(links.lookup).not.toHaveBeenCalled();
        await user.press(screen.getByRole('button', { name: 'Sair' }));
        expect(onSignOut).toHaveBeenCalledTimes(1);

        await fillProfile(user);
        await user.press(screen.getByRole('button', { name: 'Salvar perfil' }));

        await waitFor(() => expect(headerTitles()).toContain('Paula Personal quer acompanhar você'));
        expect(links.lookup).toHaveBeenCalledWith({ token: TOKEN });
    });

    it('o convite que chegou antes do login também abre o aceite depois do cadastro do perfil (DEV-0229)', async () => {
        const user = userEvent.setup();
        const links = linksApi();
        await render(
            <ClientArea
                api={fakeApi()}
                linksApi={links}
                pendingInvitationToken={TOKEN}
                linkSource={{
                    getInitialURL: async () => null,
                    addEventListener: () => ({ remove: () => undefined }),
                }}
            />,
        );

        expect(await screen.findByText('Seu perfil')).toBeOnTheScreen();
        await fillProfile(user);
        await user.press(screen.getByRole('button', { name: 'Salvar perfil' }));

        await waitFor(() => expect(headerTitles()).toContain('Paula Personal quer acompanhar você'));
        expect(links.lookup).toHaveBeenCalledWith({ token: TOKEN });
    });
});
