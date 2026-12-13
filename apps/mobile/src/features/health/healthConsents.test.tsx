import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { paletteFor } from '@fithub/design-tokens';

import {
    ApiProblemError,
    OfflineError,
    type ClientLink,
    type HealthConsent,
    type HealthConsents,
} from '../../lib/api';
import { ThemeProvider } from '../../ui';
import type { ThemeStore } from '../../ui/ThemeProvider';
import { consentRows, type HealthConsentsApi } from './healthConsentsApi';
import { HealthConsentsScreen } from './HealthConsentsScreen';

const TERMS_V1 = 'Termo v1: o profissional vê passos, sono e frequência cardíaca.';
const TERMS_V2 = 'Termo v2: texto novo, depois da revisão.';

const PERSONAL: HealthConsent = {
    linkId: 'link-personal',
    professionalId: 'prof-personal',
    professionalType: 'PERSONAL_TRAINER',
    granted: false,
    termsVersion: null,
};
const NUTRI: HealthConsent = {
    linkId: 'link-nutri',
    professionalId: 'prof-nutri',
    professionalType: 'NUTRITIONIST',
    granted: true,
    termsVersion: 'v1',
};

// A ordem dos vínculos é outra da dos aceites: a tela junta pelo linkId, não pela posição.
const LINKS: ClientLink[] = [
    { id: 'link-nutri', professionalName: 'Nina Nutri', professionalType: 'NUTRITIONIST', status: 'ACTIVE' },
    {
        id: 'link-old',
        professionalName: 'Paulo Antigo',
        professionalType: 'PERSONAL_TRAINER',
        status: 'ENDED',
    },
    {
        id: 'link-personal',
        professionalName: 'Rafa Personal',
        professionalType: 'PERSONAL_TRAINER',
        status: 'ACTIVE',
    },
];

const AGREE_RAFA = 'Li e aceito o termo de compartilhamento dos dados de saúde com Rafa Personal';
const ACCEPT_RAFA = 'Aceitar e compartilhar com Rafa Personal';

function consents(list: HealthConsent[], termsVersion = 'v1', termsText = TERMS_V1): HealthConsents {
    return { termsVersion, termsText, consents: list };
}

function fakeApi(overrides: Partial<HealthConsentsApi> = {}): HealthConsentsApi {
    return {
        consents: jest.fn(async () => consents([PERSONAL, NUTRI])),
        links: jest.fn(async () => LINKS),
        change: jest.fn(async (professionalId, body) => ({
            ...[PERSONAL, NUTRI].find((each) => each.professionalId === professionalId),
            granted: body.granted,
            termsVersion: body.termsVersion ?? null,
        })),
        ...overrides,
    };
}

describe('consentRows', () => {
    it('junta o aceite ao vínculo pelo linkId e, sem vínculo, fica com o tipo do health', () => {
        expect(consentRows([PERSONAL, NUTRI], LINKS)).toEqual([
            {
                linkId: 'link-personal',
                professionalId: 'prof-personal',
                name: 'Rafa Personal',
                type: 'PERSONAL_TRAINER',
                granted: false,
            },
            {
                linkId: 'link-nutri',
                professionalId: 'prof-nutri',
                name: 'Nina Nutri',
                type: 'NUTRITIONIST',
                granted: true,
            },
        ]);
        expect(consentRows([NUTRI], undefined)).toEqual([
            {
                linkId: 'link-nutri',
                professionalId: 'prof-nutri',
                name: undefined,
                type: 'NUTRITIONIST',
                granted: true,
            },
        ]);
    });
});

describe('HealthConsentsScreen', () => {
    it('lista cada profissional com o nome, o tipo e o estado do aceite', async () => {
        await render(<HealthConsentsScreen api={fakeApi()} />);

        expect(await screen.findByRole('header', { name: 'Rafa Personal' })).toBeOnTheScreen();
        expect(screen.getByText('Personal trainer')).toBeOnTheScreen();
        expect(screen.getByRole('header', { name: 'Nina Nutri' })).toBeOnTheScreen();
        expect(screen.getByText('Nutricionista')).toBeOnTheScreen();
        expect(screen.getByText('Não vê seus dados de saúde')).toBeOnTheScreen();
        expect(screen.getByText('Vê seus dados de saúde')).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Compartilhar com Rafa Personal' })).toBeOnTheScreen();
        expect(
            screen.getByRole('button', { name: 'Parar de compartilhar com Nina Nutri' }),
        ).toBeOnTheScreen();
        // O vínculo encerrado não tem aceite no health e não aparece.
        expect(screen.queryByText('Paulo Antigo')).not.toBeOnTheScreen();
    });

    it('sem profissional vinculado, diz que a lista está vazia', async () => {
        await render(
            <HealthConsentsScreen
                api={fakeApi({ consents: async () => consents([]), links: async () => [] })}
            />,
        );

        expect(
            await screen.findByRole('header', { name: 'Nenhum profissional vinculado.' }),
        ).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: /compartilhar/i })).not.toBeOnTheScreen();
    });

    it('ligar mostra o termo vigente e envia a versão mostrada só depois do aceite', async () => {
        const user = userEvent.setup();
        const api = fakeApi();
        await render(<HealthConsentsScreen api={api} />);

        await user.press(await screen.findByRole('button', { name: 'Compartilhar com Rafa Personal' }));

        expect(screen.getByRole('header', { name: 'Termo dos dados de saúde, versão v1' })).toBeOnTheScreen();
        expect(screen.getByText(TERMS_V1)).toBeOnTheScreen();
        expect(api.change).not.toHaveBeenCalled();

        await user.press(screen.getByRole('checkbox', { name: AGREE_RAFA }));
        expect(screen.getByRole('checkbox', { name: AGREE_RAFA })).toBeChecked();
        await user.press(screen.getByRole('button', { name: ACCEPT_RAFA }));

        expect(api.change).toHaveBeenCalledWith('prof-personal', { granted: true, termsVersion: 'v1' });
        expect(await screen.findByText('Pronto: Rafa Personal vê seus dados de saúde.')).toBeOnTheScreen();
        expect(
            screen.getByRole('button', { name: 'Parar de compartilhar com Rafa Personal' }),
        ).toBeOnTheScreen();
        expect(screen.queryByText(TERMS_V1)).not.toBeOnTheScreen();
    });

    it('sem marcar a caixa, o aceite fica desabilitado e nada é enviado', async () => {
        const user = userEvent.setup();
        const api = fakeApi();
        await render(<HealthConsentsScreen api={api} />);

        await user.press(await screen.findByRole('button', { name: 'Compartilhar com Rafa Personal' }));

        expect(screen.getByRole('checkbox', { name: AGREE_RAFA })).not.toBeChecked();
        expect(screen.getByRole('button', { name: ACCEPT_RAFA })).toBeDisabled();
        await user.press(screen.getByRole('button', { name: ACCEPT_RAFA }));
        expect(api.change).not.toHaveBeenCalled();

        // Marcar e desmarcar de novo volta a travar o envio.
        await user.press(screen.getByRole('checkbox', { name: AGREE_RAFA }));
        await user.press(screen.getByRole('checkbox', { name: AGREE_RAFA }));
        expect(screen.getByRole('button', { name: ACCEPT_RAFA })).toBeDisabled();
    });

    it('reabrir o termo traz a caixa desmarcada', async () => {
        const user = userEvent.setup();
        await render(<HealthConsentsScreen api={fakeApi()} />);

        await user.press(await screen.findByRole('button', { name: 'Compartilhar com Rafa Personal' }));
        await user.press(screen.getByRole('checkbox', { name: AGREE_RAFA }));
        await user.press(screen.getByRole('button', { name: 'Cancelar' }));
        await user.press(screen.getByRole('button', { name: 'Compartilhar com Rafa Personal' }));

        expect(screen.getByRole('checkbox', { name: AGREE_RAFA })).not.toBeChecked();
        expect(screen.getByRole('button', { name: ACCEPT_RAFA })).toBeDisabled();
    });

    it('cancelar fecha o termo sem enviar nada', async () => {
        const user = userEvent.setup();
        const api = fakeApi();
        await render(<HealthConsentsScreen api={api} />);

        await user.press(await screen.findByRole('button', { name: 'Compartilhar com Rafa Personal' }));
        await user.press(screen.getByRole('button', { name: 'Cancelar' }));

        expect(screen.queryByText(TERMS_V1)).not.toBeOnTheScreen();
        expect(api.change).not.toHaveBeenCalled();
    });

    it('desligar vai direto, sem termo e sem versão', async () => {
        const user = userEvent.setup();
        const api = fakeApi();
        await render(<HealthConsentsScreen api={api} />);

        await user.press(await screen.findByRole('button', { name: 'Parar de compartilhar com Nina Nutri' }));

        expect(api.change).toHaveBeenCalledWith('prof-nutri', { granted: false });
        expect(screen.queryByText(TERMS_V1)).not.toBeOnTheScreen();
        expect(
            await screen.findByText('Pronto: Nina Nutri não vê mais seus dados de saúde.'),
        ).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Compartilhar com Nina Nutri' })).toBeOnTheScreen();
        expect(screen.queryByText('Vê seus dados de saúde')).not.toBeOnTheScreen();
    });

    it('o termo desatualizado (409) recarrega a tela com o texto novo e a versão nova vai no aceite', async () => {
        const user = userEvent.setup();
        const consentsRead = jest
            .fn<Promise<HealthConsents>, []>()
            .mockResolvedValueOnce(consents([PERSONAL, NUTRI]))
            .mockResolvedValue(consents([PERSONAL, NUTRI], 'v2', TERMS_V2));
        const change = jest
            .fn<ReturnType<HealthConsentsApi['change']>, Parameters<HealthConsentsApi['change']>>()
            .mockRejectedValueOnce(
                new ApiProblemError(
                    409,
                    'O termo dos dados de saúde mudou. Leia a versão nova antes de ligar o aceite.',
                    {},
                ),
            )
            .mockResolvedValue({ ...PERSONAL, granted: true, termsVersion: 'v2' });
        await render(<HealthConsentsScreen api={fakeApi({ consents: consentsRead, change })} />);

        await user.press(await screen.findByRole('button', { name: 'Compartilhar com Rafa Personal' }));
        await user.press(screen.getByRole('checkbox', { name: AGREE_RAFA }));
        await user.press(screen.getByRole('button', { name: ACCEPT_RAFA }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'O termo dos dados de saúde mudou. Leia a versão nova antes de ligar o aceite.',
        );
        expect(await screen.findByText(TERMS_V2)).toBeOnTheScreen();
        expect(screen.getByRole('header', { name: 'Termo dos dados de saúde, versão v2' })).toBeOnTheScreen();
        expect(screen.queryByText(TERMS_V1)).not.toBeOnTheScreen();
        expect(consentsRead).toHaveBeenCalledTimes(2);
        // O aceite valia para o texto antigo: a caixa volta desmarcada e o envio, travado.
        expect(screen.getByRole('checkbox', { name: AGREE_RAFA })).not.toBeChecked();
        expect(screen.getByRole('button', { name: ACCEPT_RAFA })).toBeDisabled();
        await user.press(screen.getByRole('button', { name: ACCEPT_RAFA }));
        expect(change).toHaveBeenCalledTimes(1);

        await user.press(screen.getByRole('checkbox', { name: AGREE_RAFA }));
        await user.press(screen.getByRole('button', { name: ACCEPT_RAFA }));

        expect(change).toHaveBeenLastCalledWith('prof-personal', { granted: true, termsVersion: 'v2' });
        expect(await screen.findByText('Pronto: Rafa Personal vê seus dados de saúde.')).toBeOnTheScreen();
    });

    it('sem conexão ao abrir, avisa e deixa tentar de novo, sem dizer que a lista está vazia', async () => {
        const user = userEvent.setup();
        const consentsRead = jest
            .fn<Promise<HealthConsents>, []>()
            .mockRejectedValueOnce(new OfflineError())
            .mockResolvedValue(consents([PERSONAL]));
        await render(<HealthConsentsScreen api={fakeApi({ consents: consentsRead })} />);

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Sem conexão com o FitHub. Confira a internet e tente de novo.',
        );
        expect(screen.queryByText('Nenhum profissional vinculado.')).not.toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Tentar de novo' }));

        expect(await screen.findByRole('header', { name: 'Rafa Personal' })).toBeOnTheScreen();
        expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    });

    it('sem conexão ao mudar, avisa e o aceite fica como estava', async () => {
        const user = userEvent.setup();
        const api = fakeApi({ change: jest.fn(() => Promise.reject(new OfflineError())) });
        await render(<HealthConsentsScreen api={api} />);

        await user.press(await screen.findByRole('button', { name: 'Parar de compartilhar com Nina Nutri' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Sem conexão com o FitHub. Confira a internet e tente de novo.',
        );
        expect(screen.getByText('Vê seus dados de saúde')).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Parar de compartilhar com Nina Nutri' })).toBeEnabled();
        expect(api.consents).toHaveBeenCalledTimes(1);
    });

    it('sem a lista de vínculos, abre com o tipo do profissional e avisa que os nomes não vieram', async () => {
        await render(
            <HealthConsentsScreen api={fakeApi({ links: () => Promise.reject(new OfflineError()) })} />,
        );

        expect(await screen.findByRole('header', { name: 'Personal trainer' })).toBeOnTheScreen();
        expect(screen.getByRole('header', { name: 'Nutricionista' })).toBeOnTheScreen();
        expect(
            screen.getByText(/Não foi possível carregar os nomes dos profissionais agora/),
        ).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Compartilhar com Personal trainer' })).toBeOnTheScreen();
    });

    it('com os nomes, não mostra o aviso de nomes faltando', async () => {
        await render(<HealthConsentsScreen api={fakeApi()} />);

        expect(await screen.findByRole('header', { name: 'Rafa Personal' })).toBeOnTheScreen();
        expect(screen.queryByText(/Não foi possível carregar os nomes/)).not.toBeOnTheScreen();
    });

    it('sem o id do profissional, não oferece ligar nem desligar', async () => {
        const withoutIds = [PERSONAL, NUTRI].map((each) => ({ ...each, professionalId: undefined }));
        await render(<HealthConsentsScreen api={fakeApi({ consents: async () => consents(withoutIds) })} />);

        expect(await screen.findByRole('header', { name: 'Rafa Personal' })).toBeOnTheScreen();
        expect(screen.getByRole('header', { name: 'Nina Nutri' })).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: /compartilhar/i })).not.toBeOnTheScreen();
    });

    it('se a releitura depois do 409 falhar, avisa e deixa tentar de novo', async () => {
        const user = userEvent.setup();
        const consentsRead = jest
            .fn<Promise<HealthConsents>, []>()
            .mockResolvedValueOnce(consents([PERSONAL, NUTRI]))
            .mockRejectedValueOnce(new OfflineError())
            .mockResolvedValue(consents([PERSONAL, NUTRI], 'v2', TERMS_V2));
        const change = jest.fn(() =>
            Promise.reject(new ApiProblemError(409, 'O termo dos dados de saúde mudou.', {})),
        );
        await render(<HealthConsentsScreen api={fakeApi({ consents: consentsRead, change })} />);

        await user.press(await screen.findByRole('button', { name: 'Compartilhar com Rafa Personal' }));
        await user.press(screen.getByRole('checkbox', { name: AGREE_RAFA }));
        await user.press(screen.getByRole('button', { name: ACCEPT_RAFA }));

        expect(
            await screen.findByText('Sem conexão com o FitHub. Confira a internet e tente de novo.'),
        ).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Tentar de novo' }));

        expect(await screen.findByText(TERMS_V2)).toBeOnTheScreen();
    });

    it('dois toques seguidos em desligar mandam um pedido só', async () => {
        const user = userEvent.setup();
        let finish: (value: HealthConsent) => void = () => undefined;
        const change = jest.fn(
            () =>
                new Promise<HealthConsent>((resolve) => {
                    finish = resolve;
                }),
        );
        await render(<HealthConsentsScreen api={fakeApi({ change })} />);

        const button = await screen.findByRole('button', { name: 'Parar de compartilhar com Nina Nutri' });
        await user.press(button);
        await user.press(button);

        expect(change).toHaveBeenCalledTimes(1);
        await act(async () => finish({ ...NUTRI, granted: false }));
        expect(
            await screen.findByText('Pronto: Nina Nutri não vê mais seus dados de saúde.'),
        ).toBeOnTheScreen();
    });

    it('no modo escuro, o estado do aceite usa as cores do escuro', async () => {
        const dark: ThemeStore = { read: async () => 'dark', write: async () => undefined };
        await render(
            <ThemeProvider store={dark}>
                <HealthConsentsScreen api={fakeApi()} />
            </ThemeProvider>,
        );

        await waitFor(() =>
            expect(screen.getByText('Vê seus dados de saúde')).toHaveStyle({
                color: paletteFor('dark').onAccentSoft,
            }),
        );
        expect(screen.getByText('Não vê seus dados de saúde')).toHaveStyle({
            color: paletteFor('dark').textSecondary,
        });
    });
});
