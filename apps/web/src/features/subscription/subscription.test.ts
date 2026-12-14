import { describe, expect, it } from 'vitest';

import { ApiProblemError, problem } from '@/lib/api';

import { isSubscriptionExpired } from './subscription';

/** A resposta de erro do editor, lida como a web lê qualquer Problem Details. */
async function refusal(status: number, body: Record<string, unknown>): Promise<ApiProblemError> {
    return problem(
        new Response(JSON.stringify(body), {
            status,
            headers: { 'Content-Type': 'application/problem+json' },
        }),
    );
}

// DEV-0345: o bloqueio da assinatura nos editores decide pelo reason, com o status como fallback.
describe('isSubscriptionExpired', () => {
    it('a assinatura vencida e o limite de clientes ativos são bloqueio da assinatura', async () => {
        const expired = await refusal(403, {
            title: 'Assinatura vencida',
            detail: 'Sua assinatura venceu.',
            reason: 'SUBSCRIPTION_EXPIRED',
        });
        const limit = await refusal(403, {
            title: 'Limite do plano',
            detail: 'Você tem 4 clientes ativos.',
            reason: 'ACTIVE_CLIENT_LIMIT',
        });

        expect(expired.reason).toBe('SUBSCRIPTION_EXPIRED');
        expect(isSubscriptionExpired(expired)).toBe(true);
        expect(isSubscriptionExpired(limit)).toBe(true);
    });

    it('outro 403 de regra não é bloqueio da assinatura', async () => {
        const locked = await refusal(403, {
            title: 'Ficha própria só para consulta',
            detail: 'Com personal ativo, a ficha que vale é a dele.',
            reason: 'OWN_PLAN_LOCKED',
        });

        expect(locked.reason).toBe('OWN_PLAN_LOCKED');
        expect(isSubscriptionExpired(locked)).toBe(false);
    });

    it('sem reason (servidor de antes dele), o 403 do editor continua sendo da assinatura', async () => {
        const old = await refusal(403, { title: 'Assinatura vencida', detail: 'Sua assinatura venceu.' });

        expect(old.reason).toBeNull();
        expect(isSubscriptionExpired(old)).toBe(true);
    });

    it('o reason da assinatura em outro status, ou outro erro, não é bloqueio da assinatura', async () => {
        const conflict = await refusal(409, {
            title: 'Conflito',
            detail: 'x',
            reason: 'SUBSCRIPTION_EXPIRED',
        });

        expect(isSubscriptionExpired(conflict)).toBe(false);
        expect(isSubscriptionExpired(new Error('rede'))).toBe(false);
    });
});
