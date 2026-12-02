import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { fetchMySubscription, startSubscriptionCheckout, type Subscription } from '@/lib/api';
import { config } from '@/lib/config';

import { DATE, offerText, subscriptionKey } from './subscription';

/**
 * Plano e assinatura do profissional (DEV-0102, PRD seção 9.2): o estado, o preço da oferta e o checkout do Asaas.
 * Na volta do checkout, o aviso só diz o que aconteceu: quem confirma o pagamento é o webhook do Asaas, não a volta.
 */
export function SubscriptionPage() {
    const apiFetch = useApiFetch();
    const queryClient = useQueryClient();
    const [search] = useSearchParams();
    const back = search.get('retorno');
    const notice = useRef<HTMLDivElement>(null);

    const subscription = useQuery({
        queryKey: subscriptionKey,
        queryFn: () => fetchMySubscription(apiFetch, config.accountApiUrl),
    });

    // Na volta do checkout, o foco vai para o aviso, e o estado é lido de novo.
    useEffect(() => {
        if (back === 'sucesso' || back === 'cancelado') {
            notice.current?.focus();
            void queryClient.invalidateQueries({ queryKey: subscriptionKey });
        }
    }, [back, queryClient]);

    const checkout = useMutation({
        mutationFn: () => startSubscriptionCheckout(apiFetch, config.accountApiUrl),
        onSuccess: (created) => window.location.assign(created.checkoutUrl),
    });

    return (
        <section className="space-y-4" aria-labelledby="assinatura-titulo">
            <h3 id="assinatura-titulo" className="text-2xl font-bold">
                Plano e assinatura
            </h3>

            {back === 'sucesso' ? (
                <Alert ref={notice} tabIndex={-1} role="status" tone="attention">
                    Pagamento enviado. A confirmação chega do Asaas em instantes; atualize esta página para
                    ver o estado novo.
                </Alert>
            ) : null}
            {back === 'cancelado' ? (
                <Alert ref={notice} tabIndex={-1} role="status" tone="info">
                    Pagamento cancelado. Nada foi cobrado.
                </Alert>
            ) : null}

            {subscription.isPending ? <p>Carregando a assinatura…</p> : null}
            {subscription.isError ? (
                <div role="alert" className="space-y-2">
                    <p>Não foi possível carregar a assinatura. {subscription.error.message}</p>
                    <Button variant="outline" size="sm" onClick={() => void subscription.refetch()}>
                        Tentar de novo
                    </Button>
                </div>
            ) : null}

            {subscription.data ? (
                <Card className="max-w-xl space-y-4">
                    <StatusBadge plan={subscription.data.plan} />
                    <SubscriptionStatus subscription={subscription.data} />
                    {subscription.data.offer ? (
                        <p>
                            <span className="font-medium">Plano mensal:</span>{' '}
                            {offerText(subscription.data.offer)}
                        </p>
                    ) : null}
                    {subscription.data.status === 'ACTIVE' ? null : (
                        <div className="space-y-2">
                            <Button onClick={() => checkout.mutate()} disabled={checkout.isPending}>
                                {checkout.isPending ? 'Abrindo o pagamento…' : 'Assinar com cartão'}
                            </Button>
                            {checkout.isError ? <p role="alert">{checkout.error.message}</p> : null}
                        </div>
                    )}
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void subscription.refetch()}
                        disabled={subscription.isFetching}
                    >
                        Atualizar o estado
                    </Button>
                </Card>
            ) : null}
        </section>
    );
}

const BADGE = 'inline-block rounded-full px-2 py-0.5 text-xs font-medium';

const PLAN_NAMES: Record<Subscription['plan'], string> = {
    START: 'Início',
    PROFESSIONAL: 'Profissional',
    UNLIMITED: 'Ilimitado',
};

/** O plano em vigor em etiqueta (DEV-0217, DEV-0230); a frase completa vem logo abaixo, então nunca fica só na cor. */
function StatusBadge({ plan }: { plan: Subscription['plan'] }) {
    return <span className={`${BADGE} bg-accent text-accent-foreground`}>{PLAN_NAMES[plan]}</span>;
}

/** Quantos clientes ativos o plano permite, em texto. */
function limitText(max: Subscription['maxActiveClients']): string {
    if (max == null) return 'sem limite de clientes ativos';
    if (max === 0) return 'sem clientes ativos';
    return max === 1 ? 'com até 1 cliente ativo' : `com até ${max} clientes ativos`;
}

/** O estado em texto, nunca só por cor (critério de acessibilidade). */
function SubscriptionStatus({ subscription }: { subscription: Subscription }) {
    if (subscription.status === 'ACTIVE' && subscription.paidUntil) {
        return (
            <p>
                <span className="font-medium">Estado:</span> plano {PLAN_NAMES[subscription.plan]} ativo, até{' '}
                {DATE.format(new Date(subscription.paidUntil))}, {limitText(subscription.maxActiveClients)}.
            </p>
        );
    }
    return (
        <>
            <p>
                <span className="font-medium">Estado:</span> plano Início, grátis,{' '}
                {limitText(subscription.maxActiveClients)}.
            </p>
            <RegistrationNotice registration={subscription.registration} />
        </>
    );
}

/**
 * Por que o Início não libera clientes (FR-60, DEV-0231): o registro no conselho ainda não foi conferido, ou não
 * conferiu. Os planos pagos não dependem da conferência.
 */
function RegistrationNotice({ registration }: { registration: Subscription['registration'] }) {
    if (registration === 'DECLARED') {
        return (
            <Alert tone="info" role="status">
                Seu registro no conselho ainda está em conferência. O plano Início libera clientes depois
                dela; os planos pagos não dependem dela.
            </Alert>
        );
    }
    if (registration === 'REJECTED') {
        return (
            <Alert tone="attention" role="status">
                Não conseguimos conferir seu registro na consulta pública do conselho. Confira o número e a UF
                no seu cadastro. Os planos pagos continuam disponíveis.
            </Alert>
        );
    }
    return null;
}
