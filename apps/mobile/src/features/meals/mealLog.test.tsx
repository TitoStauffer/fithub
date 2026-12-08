import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import {
    ApiProblemError,
    OfflineError,
    type MealLog,
    type MealLogInput,
    type MealPlanToday,
} from '../../lib/api';
import { MealLogScreen } from './MealLogScreen';
import type { MealPhotoSource } from './mealPhotoSource';
import { amountInput, consumedShare, eatenFraction, parseAmount, type MealsApi } from './mealsApi';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'id-do-aparelho' }));

// Telas inteiras no Jest: com os testes em paralelo, o primeiro render passa dos 5 s padrão.
jest.setTimeout(20_000);

const rice = {
    foodId: 'f-rice',
    foodName: 'Arroz, tipo 1, cozido',
    baseUnit: 'G' as const,
    amount: 100,
    alternatives: [
        { foodId: 'f-pasta', foodName: 'Macarrão, trigo, cozido', baseUnit: 'G' as const, amount: 80 },
        { foodId: 'f-potato', foodName: 'Batata, inglesa, cozida', baseUnit: 'G' as const, amount: 150 },
    ],
};
const beans = {
    foodId: 'f-beans',
    foodName: 'Feijão, carioca, cozido',
    baseUnit: 'G' as const,
    amount: 50,
    alternatives: [],
};

function today(logs: MealLog[] = []): MealPlanToday {
    return {
        plan: {
            id: 'mp-1',
            version: 1,
            name: 'Plano',
            meals: [
                { position: 0, name: 'Café', items: [beans] },
                { position: 1, name: 'Almoço', items: [rice, beans] },
            ],
        },
        logs,
    };
}

function api(overrides: Partial<MealsApi> = {}): MealsApi {
    return {
        today: jest.fn(async () => today()),
        log: jest.fn(async (logId: string, body: MealLogInput) => ({ id: logId, ...body }) as MealLog),
        requestPhotoUpload: jest.fn(async () => ({ uploadUrl: 'https://s3/upload', uploadId: 'u-1' })),
        uploadPhoto: jest.fn(async () => undefined),
        confirmPhoto: jest.fn(
            async (logId: string) => ({ id: logId, photoUrl: 'https://s3/ler' }) as MealLog,
        ),
        ...overrides,
    };
}

function photos(overrides: Partial<MealPhotoSource> = {}): MealPhotoSource {
    return {
        take: jest.fn(async () => ({
            uri: 'file:///cache/prato.jpg',
            contentType: 'image/jpeg',
            fromCamera: true,
        })),
        pick: jest.fn(async () => ({
            uri: 'content://galeria/prato.png',
            contentType: 'image/png',
            fromCamera: false,
        })),
        discard: jest.fn(async () => undefined),
        ...overrides,
    };
}

describe('registro da refeição', () => {
    it('registra a refeição parcial com a alternativa usada, o desvio e a foto da câmera', async () => {
        const user = userEvent.setup();
        const meals = api();
        const camera = photos();
        const onDone = jest.fn();
        await render(
            <MealLogScreen api={meals} photos={camera} today={today()} mealPosition={1} onDone={onDone} />,
        );

        await user.press(screen.getByRole('radio', { name: 'Parcial' }));
        await user.press(screen.getByRole('button', { name: 'Trocar Arroz, tipo 1, cozido' }));
        await user.press(screen.getByRole('radio', { name: 'Batata, inglesa, cozida (150 g)' }));
        // A linha do alimento mostra a troca.
        expect(screen.getByText('150 g, no lugar de Arroz, tipo 1, cozido')).toBeOnTheScreen();
        await user.type(screen.getByLabelText('Desvio (opcional)'), 'Comi só metade');
        await user.press(screen.getByRole('button', { name: 'Tirar foto' }));
        expect(
            await screen.findByText('Foto do prato escolhida: vai junto com o registro.'),
        ).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Salvar registro' }));

        await waitFor(() => expect(onDone).toHaveBeenCalledWith(true));
        expect(meals.log).toHaveBeenCalledWith('id-do-aparelho', {
            planId: 'mp-1',
            mealPosition: 1,
            status: 'PARTIAL',
            substitutions: [{ itemPosition: 0, alternative: 1 }],
            // Sem mexer nas quantidades, nenhuma porção: tudo foi comido como prescrito.
            portions: [],
            deviation: 'Comi só metade',
        });
        expect(meals.requestPhotoUpload).toHaveBeenCalledWith('id-do-aparelho', 'image/jpeg');
        expect(meals.uploadPhoto).toHaveBeenCalledWith(
            'https://s3/upload',
            'file:///cache/prato.jpg',
            'image/jpeg',
        );
        expect(meals.confirmPhoto).toHaveBeenCalledWith('id-do-aparelho', 'u-1');
        // A foto tirada para o envio não fica no aparelho.
        expect(camera.discard).toHaveBeenCalledWith('file:///cache/prato.jpg');
    });

    it('a refeição não feita vai sem alternativa, e a foto da galeria não é apagada do aparelho', async () => {
        const user = userEvent.setup();
        const meals = api();
        const gallery = photos();
        await render(
            <MealLogScreen
                api={meals}
                photos={gallery}
                today={today()}
                mealPosition={1}
                onDone={jest.fn()}
            />,
        );

        await user.press(screen.getByRole('radio', { name: 'Comi tudo' }));
        await user.press(screen.getByRole('button', { name: 'Trocar Arroz, tipo 1, cozido' }));
        await user.press(screen.getByRole('radio', { name: 'Macarrão, trigo, cozido (80 g)' }));
        await user.press(screen.getByRole('radio', { name: 'Não comi' }));
        expect(screen.queryByRole('button', { name: 'Trocar Arroz, tipo 1, cozido' })).toBeNull();
        await user.press(screen.getByRole('button', { name: 'Escolher da galeria' }));
        await user.press(screen.getByRole('button', { name: 'Salvar registro' }));

        await waitFor(() => expect(meals.confirmPhoto).toHaveBeenCalled());
        expect(meals.log).toHaveBeenCalledWith(
            'id-do-aparelho',
            expect.objectContaining({ status: 'SKIPPED', substitutions: [] }),
        );
        expect(meals.requestPhotoUpload).toHaveBeenCalledWith('id-do-aparelho', 'image/png');
        expect(gallery.discard).not.toHaveBeenCalled();
    });

    it('corrige o registro de hoje com o mesmo id, começando pelo que já foi registrado', async () => {
        const user = userEvent.setup();
        const meals = api();
        const existing: MealLog = {
            id: 'l-antigo',
            mealPosition: 1,
            status: 'DONE',
            substitutions: [{ itemPosition: 0, alternative: 0 }],
            deviation: 'Sem sal',
            photoUrl: 'https://s3/ler',
        };
        await render(
            <MealLogScreen
                api={meals}
                photos={photos()}
                today={today([existing])}
                mealPosition={1}
                newId={() => 'id-novo'}
                onDone={jest.fn()}
            />,
        );

        expect(screen.getByText('Corrigir registro: Almoço')).toBeOnTheScreen();
        expect(screen.getByRole('radio', { name: 'Comi tudo' })).toBeChecked();
        expect(screen.getByText('80 g, no lugar de Arroz, tipo 1, cozido')).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Trocar Arroz, tipo 1, cozido' }));
        expect(screen.getByRole('radio', { name: 'Macarrão, trigo, cozido (80 g)' })).toBeChecked();
        expect(screen.getByLabelText('Desvio (opcional)')).toHaveDisplayValue('Sem sal');
        expect(screen.getByText('Foto do prato já enviada. Escolha outra para trocar.')).toBeOnTheScreen();
        await user.press(screen.getByRole('radio', { name: 'Arroz, tipo 1, cozido (100 g)' }));
        await user.press(screen.getByRole('button', { name: 'Salvar registro' }));

        await waitFor(() => expect(meals.log).toHaveBeenCalled());
        expect(meals.log).toHaveBeenCalledWith(
            'l-antigo',
            expect.objectContaining({ status: 'DONE', substitutions: [] }),
        );
        expect(meals.requestPhotoUpload).not.toHaveBeenCalled();
    });

    it('o registro com a foto apagada por inatividade mostra o aviso no lugar dela (DEV-0311)', async () => {
        const existing: MealLog = {
            id: 'l-antigo',
            mealPosition: 1,
            status: 'DONE',
            substitutions: [],
            photoErasedForInactivityAt: '2026-11-20T12:00:00Z',
        };
        await render(
            <MealLogScreen
                api={api()}
                photos={photos()}
                today={today([existing])}
                mealPosition={1}
                newId={() => 'id-novo'}
                onDone={jest.fn()}
            />,
        );

        expect(
            screen.getByText(
                'As fotos desta refeição foram apagadas depois de 6 meses sem entrar no plano grátis.',
            ),
        ).toBeOnTheScreen();
        expect(screen.queryByText('Foto do prato (opcional)')).not.toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Tirar foto' })).toBeOnTheScreen();
    });

    it('valida antes de enviar e mostra o 409 como aviso', async () => {
        const user = userEvent.setup();
        const meals = api({
            log: jest.fn(async () => {
                throw new ApiProblemError(
                    409,
                    'O registro só pode ser corrigido no dia em que foi feito.',
                    {},
                );
            }),
        });
        const onDone = jest.fn();
        await render(
            <MealLogScreen api={meals} photos={photos()} today={today()} mealPosition={0} onDone={onDone} />,
        );

        await user.type(screen.getByLabelText('Desvio (opcional)'), 'a'.repeat(501));
        await user.press(screen.getByRole('button', { name: 'Salvar registro' }));
        expect(screen.getByText('Escolha como foi a refeição.')).toBeOnTheScreen();
        expect(screen.getByText('O desvio pode ter até 500 caracteres.')).toBeOnTheScreen();
        expect(meals.log).not.toHaveBeenCalled();

        await user.clear(screen.getByLabelText('Desvio (opcional)'));
        await user.press(screen.getByRole('radio', { name: 'Comi tudo' }));
        await user.press(screen.getByRole('button', { name: 'Salvar registro' }));
        expect(
            await screen.findByText(
                'Não deu para gravar: O registro só pode ser corrigido no dia em que foi feito.',
            ),
        ).toBeOnTheScreen();
        expect(onDone).not.toHaveBeenCalled();
    });

    it('sem conexão, avisa e reenvia com o mesmo id', async () => {
        const user = userEvent.setup();
        const log = jest
            .fn<Promise<MealLog>, [string, MealLogInput]>()
            .mockRejectedValueOnce(new OfflineError())
            .mockImplementationOnce(async (logId, body) => ({ id: logId, ...body }) as MealLog);
        const onDone = jest.fn();
        let ids = 0;
        await render(
            <MealLogScreen
                api={api({ log })}
                photos={photos()}
                today={today()}
                mealPosition={0}
                newId={() => `id-${++ids}`}
                onDone={onDone}
            />,
        );

        await user.press(screen.getByRole('radio', { name: 'Comi tudo' }));
        await user.press(screen.getByRole('button', { name: 'Salvar registro' }));
        expect(await screen.findByText(/Sem conexão com o FitHub/)).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Salvar registro' }));

        await waitFor(() => expect(onDone).toHaveBeenCalledWith(true));
        expect(log.mock.calls.map(([logId]) => logId)).toEqual(['id-1', 'id-1']);
    });

    it('o erro de campo da API aparece no formulário', async () => {
        const user = userEvent.setup();
        const meals = api({
            log: jest.fn(async () => {
                throw new ApiProblemError(400, 'Um ou mais campos são inválidos.', {
                    deviation: 'O desvio pode ter até 500 caracteres.',
                });
            }),
        });
        await render(
            <MealLogScreen
                api={meals}
                photos={photos()}
                today={today()}
                mealPosition={0}
                onDone={jest.fn()}
            />,
        );

        await user.press(screen.getByRole('radio', { name: 'Parcial' }));
        await user.press(screen.getByRole('button', { name: 'Salvar registro' }));
        expect(await screen.findByText('O desvio pode ter até 500 caracteres.')).toBeOnTheScreen();
    });
});

describe('parcial com a quantidade comida (DEV-0255)', () => {
    const riceField = 'Quanto comeu de Arroz, tipo 1, cozido (g)';
    const beansField = 'Quanto comeu de Feijão, carioca, cozido (g)';

    async function openPartial(meals: MealsApi, logs: MealLog[] = []) {
        const user = userEvent.setup();
        const onDone = jest.fn();
        await render(
            <MealLogScreen
                api={meals}
                photos={photos()}
                today={today(logs)}
                mealPosition={1}
                onDone={onDone}
            />,
        );
        return { user, onDone };
    }

    it('"Não comi" no lugar de "Não feita", com o que é ficar sem registro', async () => {
        await openPartial(api());
        expect(screen.getByRole('radio', { name: 'Comi tudo' })).toBeOnTheScreen();
        expect(screen.getByRole('radio', { name: 'Não comi' })).toBeOnTheScreen();
        expect(screen.queryByRole('radio', { name: 'Não feita' })).toBeNull();
        expect(
            screen.getByText('Sem marcar nada, a refeição fica “sem registro” e não conta na aderência.'),
        ).toBeOnTheScreen();
        // A quantidade só aparece na parcial.
        expect(screen.queryByLabelText(riceField)).toBeNull();
    });

    it('cada alimento vem com a prescrita; os atalhos e o digitado vão como porções', async () => {
        const meals = api();
        const { user, onDone } = await openPartial(meals);
        await user.press(screen.getByRole('radio', { name: 'Parcial' }));
        expect(
            screen.getByText('Quanto você comeu de cada alimento? Ajuste só o que mudou.'),
        ).toBeOnTheScreen();
        expect(screen.getByLabelText(riceField).props.value).toBe('100');
        expect(screen.getByLabelText(beansField).props.value).toBe('50');
        expect(screen.getByText('prescrito 100 g')).toBeOnTheScreen();
        expect(screen.getByText(/cerca de 100% desta refeição/)).toBeOnTheScreen();

        // ½ do arroz pelo atalho; o feijão digitado.
        await user.press(screen.getAllByRole('radio', { name: '½' })[0]!);
        expect(screen.getByLabelText(riceField).props.value).toBe('50');
        expect(screen.getAllByRole('radio', { name: '½' })[0]).toBeChecked();
        await user.clear(screen.getByLabelText(beansField));
        await user.type(screen.getByLabelText(beansField), '12,5');
        // (0,5 + 0,25) / 2.
        expect(screen.getByText(/cerca de 38% desta refeição/)).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Salvar registro' }));

        await waitFor(() => expect(onDone).toHaveBeenCalledWith(true));
        expect(meals.log).toHaveBeenCalledWith(
            'id-do-aparelho',
            expect.objectContaining({
                status: 'PARTIAL',
                portions: [
                    { itemPosition: 0, amount: 50 },
                    { itemPosition: 1, amount: 12.5 },
                ],
            }),
        );
    });

    it('trocado o alimento, a quantidade volta à prescrita da alternativa', async () => {
        const { user } = await openPartial(api());
        await user.press(screen.getByRole('radio', { name: 'Parcial' }));
        await user.press(screen.getAllByRole('radio', { name: '¼' })[0]!);
        expect(screen.getByLabelText(riceField).props.value).toBe('25');
        await user.press(screen.getByRole('button', { name: 'Trocar Arroz, tipo 1, cozido' }));
        await user.press(screen.getByRole('radio', { name: 'Batata, inglesa, cozida (150 g)' }));
        expect(screen.getByLabelText('Quanto comeu de Batata, inglesa, cozida (g)').props.value).toBe('150');
        expect(screen.getByText('prescrito 150 g')).toBeOnTheScreen();
    });

    it('acima da prescrita ou sem número não envia', async () => {
        const meals = api();
        const { user } = await openPartial(meals);
        await user.press(screen.getByRole('radio', { name: 'Parcial' }));
        await user.clear(screen.getByLabelText(riceField));
        await user.type(screen.getByLabelText(riceField), '120');
        await user.clear(screen.getByLabelText(beansField));
        await user.type(screen.getByLabelText(beansField), 'metade');
        await user.press(screen.getByRole('button', { name: 'Salvar registro' }));
        expect(await screen.findByText('Informe de 0 a 100 g.')).toBeOnTheScreen();
        expect(screen.getByText('Informe de 0 a 50 g.')).toBeOnTheScreen();
        expect(meals.log).not.toHaveBeenCalled();
    });

    it('a correção abre com as porções gravadas, e "Comi tudo" vai sem porção', async () => {
        const meals = api();
        const existing = {
            id: 'l-1',
            mealPosition: 1,
            status: 'PARTIAL',
            substitutions: [],
            portions: [{ itemPosition: 0, amount: 75 }],
            eatenFraction: 0.875,
        } as MealLog;
        const { user, onDone } = await openPartial(meals, [existing]);
        expect(screen.getByLabelText(riceField).props.value).toBe('75');
        expect(screen.getAllByRole('radio', { name: '¾' })[0]).toBeChecked();
        await user.press(screen.getByRole('radio', { name: 'Comi tudo' }));
        await user.press(screen.getByRole('button', { name: 'Salvar registro' }));
        await waitFor(() => expect(onDone).toHaveBeenCalledWith(true));
        expect(meals.log).toHaveBeenCalledWith(
            'l-1',
            expect.objectContaining({ status: 'DONE', portions: [] }),
        );
    });
});

describe('contas da parcial (DEV-0255)', () => {
    it('a proporção é a média do comido sobre o prescrito, e a parcial sem porção conta metade', () => {
        expect(eatenFraction([100, 50], [50, 50])).toBe(0.75);
        expect(eatenFraction([100], [150])).toBe(1);
        expect(consumedShare({ status: 'PARTIAL', eatenFraction: 0.25 })).toBe(0.25);
        expect(consumedShare({ status: 'PARTIAL' })).toBe(0.5);
        expect(consumedShare({ status: 'DONE', eatenFraction: 0.25 })).toBe(1);
        expect(parseAmount('12,5')).toBe(12.5);
        expect(parseAmount('-1')).toBeUndefined();
        expect(parseAmount('')).toBeUndefined();
        expect(amountInput(1500)).toBe('1500');
    });
});
