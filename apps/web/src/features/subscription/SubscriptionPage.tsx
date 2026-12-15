import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useProfessionalTerms, type ProfessionalTerms } from '@/features/auth/professionalTerms';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { CLIENTS_KEY, useClientApi } from '@/features/clients/useClientApi';
import {
    changeSubscriptionPlan,
    fetchMySubscription,
    startSubscriptionCheckout,
    type PlanChange,
    type PlanOption,
    type ProfessionalPlan,
    type Subscription,
} from '@/lib/api';
import { config } from '@/lib/config';

import { changeTakesEffect, DATE, limitText, MONEY, PLAN_NAMES, subscriptionKey } from './subscription';

/**
 * Plano e assinatura do profissional (DEV-0102, DEV-0301, PRD seção 9.2): o plano em vigor, o limite, os clientes
 * ativos, a escolha do plano no checkout do Asaas e a troca de plano. Na volta do checkout, o aviso só diz o que
 * aconteceu: quem confirma o pagamento é o webhook do Asaas, não a volta.
 */
export function SubscriptionPage() {
    const apiFetch = useApiFetch();
    const terms = useProfessionalTerms();
    const clientApi = useClientApi();
    const queryClient = useQueryClient();
    const [search] = useSearchParams();
    const back = search.get('retorno');
    const notice = useRef<HTMLDivElement>(null);

    const subscription = useQuery({
        queryKey: subscriptionKey,
        queryFn: () => fetchMySubscription(apiFetch, config.accountApiUrl),
    });
    // Cliente ativo é o de vínculo ativo dentro do acompanhamento (DEV-0246): o vencido ainda renovável não conta.
    const clients = useQuery({ queryKey: CLIENTS_KEY, queryFn: () => clientApi.listClients() });
    const activeClients = clients.data?.filter((client) => !client.expired).length;

    // Na volta do checkout, o foco vai para o aviso, e o estado é lido de novo.
    useEffect(() => {
        if (back === 'sucesso' || back === 'cancelado') {
            notice.current?.focus();
            void queryClient.invalidateQueries({ queryKey: subscriptionKey });
        }
    }, [back, queryClient]);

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
                <>
                    <Card className="max-w-xl space-y-4">
                        <StatusBadge plan={subscription.data.plan} />
                        <SubscriptionStatus subscription={subscription.data} />
                        <BillingValue subscription={subscription.data} />
                        <p>
                            <span className="font-medium">{terms.Many} ativos:</span>{' '}
                            {clients.isError
                                ? 'não foi possível contar agora.'
                                : activeClients === undefined
                                  ? 'contando…'
                                  : activeClients}
                        </p>
                        <BillingNotice subscription={subscription.data} />
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void subscription.refetch()}
                            disabled={subscription.isFetching}
                        >
                            Atualizar o estado
                        </Button>
                    </Card>
                    <PlanActions subscription={subscription.data} activeClients={activeClients} />
                </>
            ) : null}
        </section>
    );
}

const BADGE = 'inline-block rounded-full px-2 py-0.5 text-xs font-medium';

/** O plano em vigor em etiqueta (DEV-0217, DEV-0230); a frase completa vem logo abaixo, então nunca fica só na cor. */
function StatusBadge({ plan }: { plan: Subscription['plan'] }) {
    return <span className={`${BADGE} bg-accent text-accent-foreground`}>{PLAN_NAMES[plan]}</span>;
}

/** O estado em texto, nunca só por cor (critério de acessibilidade). */
function SubscriptionStatus({ subscription }: { subscription: Subscription }) {
    const terms = useProfessionalTerms();
    if (subscription.status === 'ACTIVE' && subscription.paidUntil) {
        return (
            <p>
                <span className="font-medium">Estado:</span> plano {PLAN_NAMES[subscription.plan]} ativo, até{' '}
                {DATE.format(new Date(subscription.paidUntil))},{' '}
                {limitText(subscription.maxActiveClients, terms)}.
            </p>
        );
    }
    return (
        <>
            <p>
                <span className="font-medium">Estado:</span> plano Início, grátis,{' '}
                {limitText(subscription.maxActiveClients, terms)}.
            </p>
            <RegistrationNotice registration={subscription.registration} />
        </>
    );
}

/**
 * O que a assinatura do Asaas vai fazer no fim do período pago, quando difere do plano em vigor: a descida agendada ou o
 * cancelamento (DEV-0300).
 */
function BillingNotice({ subscription }: { subscription: Subscription }) {
    if (subscription.status !== 'ACTIVE' || !subscription.paidUntil) return null;
    const end = DATE.format(new Date(subscription.paidUntil));
    if (subscription.billingPlan === null) {
        return (
            <Alert tone="info" role="status">
                Assinatura cancelada: o plano {PLAN_NAMES[subscription.plan]} vale até {end}; depois, você
                volta ao Início e pode assinar de novo.
            </Alert>
        );
    }
    if (subscription.billingPlan !== subscription.plan) {
        return (
            <Alert tone="info" role="status">
                Troca agendada: a partir de {end}, seu plano passa a ser o{' '}
                {PLAN_NAMES[subscription.billingPlan]}.
            </Alert>
        );
    }
    return null;
}

/**
 * Quanto a assinatura do Asaas cobra por mês (DEV-0362) e, quando o admin mudou o preço do plano dela, o preço da
 * próxima cobrança (DEV-0361). Sem assinatura viva, não há cobrança. Com o valor ainda desconhecido (assinatura ligada
 * antes da DEV-0361), vale o preço do plano no catálogo, e o aviso não aparece: o `nextBillingValue` seria esse mesmo
 * preço.
 */
function BillingValue({ subscription }: { subscription: Subscription }) {
    const plan = subscription.billingPlan;
    if (!plan) return null;
    const known = subscription.billingValue != null;
    const current = subscription.billingValue ?? priceOf(subscription, plan);
    const next = known ? subscription.nextBillingValue : null;
    return (
        <>
            <p>
                <span className="font-medium">Cobrança:</span> {MONEY.format(current)} por mês.
            </p>
            {next != null ? (
                <Alert tone="info" role="status">
                    Depois da próxima cobrança, a assinatura passa a {MONEY.format(next)} por mês.
                </Alert>
            ) : null}
        </>
    );
}

/**
 * Por que o Início não libera clientes (FR-60, DEV-0231): o registro no conselho ainda não foi conferido, ou não
 * conferiu. Os planos pagos não dependem da conferência.
 */
function RegistrationNotice({ registration }: { registration: Subscription['registration'] }) {
    const terms = useProfessionalTerms();
    if (registration === 'DECLARED') {
        return (
            <Alert tone="info" role="status">
                Seu registro no conselho ainda está em conferência. O plano Início libera {terms.many} depois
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

/** O preço e o limite de um plano, em texto. */
function planText(option: PlanOption, terms: ProfessionalTerms): string {
    const price = option.price === 0 ? 'grátis' : `${MONEY.format(option.price)} por mês`;
    return `${price}, ${limitText(option.maxActiveClients, terms)}`;
}

/**
 * O que dá para fazer com o plano: sem assinatura no Asaas, escolher o plano pago e ir ao checkout (DEV-0232); com ela,
 * trocar de plano (DEV-0300). Depois de cancelar, só resta esperar o fim do período pago.
 */
function PlanActions({
    subscription,
    activeClients,
}: {
    subscription: Subscription;
    activeClients?: number;
}) {
    if (subscription.billingPlan !== null) {
        return <PlanChangeCard subscription={subscription} activeClients={activeClients} />;
    }
    if (subscription.status === 'ACTIVE') return null;
    return <CheckoutCard plans={subscription.plans} />;
}

/** A escolha do plano pago, com o preço e o limite vindos da API, e o checkout do Asaas. */
function CheckoutCard({ plans }: { plans: PlanOption[] }) {
    const apiFetch = useApiFetch();
    const terms = useProfessionalTerms();
    const checkout = useMutation({
        mutationFn: (plan: ProfessionalPlan) =>
            startSubscriptionCheckout(apiFetch, config.accountApiUrl, plan),
        onSuccess: (created) => window.location.assign(created.checkoutUrl),
    });
    const paid = plans.filter((option) => option.plan !== 'START');

    return (
        <Card className="max-w-xl space-y-4">
            <h4 className="text-lg font-semibold">Assinar um plano pago</h4>
            <ul className="space-y-3">
                {paid.map((option) => (
                    <li key={option.plan} className="space-y-2">
                        <p>
                            <span className="font-medium">{PLAN_NAMES[option.plan]}:</span>{' '}
                            {planText(option, terms)}.
                        </p>
                        <Button onClick={() => checkout.mutate(option.plan)} disabled={checkout.isPending}>
                            {checkout.isPending && checkout.variables === option.plan
                                ? 'Abrindo o pagamento…'
                                : `Assinar o ${PLAN_NAMES[option.plan]} com cartão`}
                        </Button>
                    </li>
                ))}
            </ul>
            {checkout.isError ? <p role="alert">{checkout.error.message}</p> : null}
        </Card>
    );
}

/** O texto de quando a troca vale, antes de confirmar. */
function timingText(subscription: Subscription, target: ProfessionalPlan): string {
    const when = changeTakesEffect(subscription, target);
    if (target === 'START') {
        return when
            ? `A assinatura é cancelada no Asaas. O plano ${PLAN_NAMES[subscription.plan]} segue até ${DATE.format(when)}; depois, você volta ao Início.`
            : 'A assinatura é cancelada no Asaas, e você volta ao Início agora.';
    }
    return when
        ? `A troca vale em ${DATE.format(when)}, no fim do período já pago; até lá, segue o plano ${PLAN_NAMES[subscription.plan]}. Depois, a cobrança passa a ser de ${MONEY.format(priceOf(subscription, target))} por mês.`
        : `A troca vale agora, sem cobrança da diferença; a próxima cobrança já vem com ${MONEY.format(priceOf(subscription, target))} por mês.`;
}

function priceOf(subscription: Subscription, plan: ProfessionalPlan): number {
    return subscription.plans.find((option) => option.plan === plan)?.price ?? 0;
}

/**
 * A troca de plano (DEV-0300), com confirmação: o painel diz quando a troca vale e, se os clientes ativos passam do
 * limite novo, avisa das travas antes de confirmar (DEV-0246).
 */
function PlanChangeCard({
    subscription,
    activeClients,
}: {
    subscription: Subscription;
    activeClients?: number;
}) {
    const apiFetch = useApiFetch();
    const terms = useProfessionalTerms();
    const queryClient = useQueryClient();
    const [target, setTarget] = useState<ProfessionalPlan | null>(null);
    const [done, setDone] = useState<PlanChange | null>(null);
    const confirm = useRef<HTMLDivElement>(null);
    const result = useRef<HTMLDivElement>(null);

    const change = useMutation({
        mutationFn: (plan: ProfessionalPlan) => changeSubscriptionPlan(apiFetch, config.accountApiUrl, plan),
        onSuccess: (changed) => {
            setTarget(null);
            setDone(changed);
            void queryClient.invalidateQueries({ queryKey: subscriptionKey });
        },
    });

    // O foco acompanha o painel de confirmação e, depois, o resultado.
    useEffect(() => {
        if (target) confirm.current?.focus();
    }, [target]);
    useEffect(() => {
        if (done) result.current?.focus();
    }, [done]);

    const others = subscription.plans.filter((option) => option.plan !== subscription.billingPlan);
    const chosen = subscription.plans.find((option) => option.plan === target);

    return (
        <Card className="max-w-xl space-y-4">
            <h4 className="text-lg font-semibold">Trocar de plano</h4>
            {done ? (
                <Alert ref={result} tabIndex={-1} role="status" tone="info">
                    {doneText(done)}
                </Alert>
            ) : null}
            <ul className="space-y-3">
                {others.map((option) => (
                    <li key={option.plan} className="space-y-2">
                        <p>
                            <span className="font-medium">{PLAN_NAMES[option.plan]}:</span>{' '}
                            {planText(option, terms)}.
                        </p>
                        <Button
                            variant="outline"
                            onClick={() => {
                                setDone(null);
                                change.reset();
                                setTarget(option.plan);
                            }}
                            disabled={change.isPending}
                        >
                            {option.plan === 'START'
                                ? 'Voltar ao Início'
                                : `Mudar para o ${PLAN_NAMES[option.plan]}`}
                        </Button>
                    </li>
                ))}
            </ul>

            {chosen ? (
                <div
                    ref={confirm}
                    tabIndex={-1}
                    role="group"
                    aria-labelledby="troca-titulo"
                    className="space-y-3 rounded-md border border-border p-4"
                >
                    <p id="troca-titulo" className="font-medium">
                        Confirmar a troca para o {PLAN_NAMES[chosen.plan]}?
                    </p>
                    <p>{timingText(subscription, chosen.plan)}</p>
                    <OverLimitWarning
                        option={chosen}
                        activeClients={activeClients}
                        when={changeTakesEffect(subscription, chosen.plan)}
                    />
                    <div className="flex gap-2">
                        <Button onClick={() => change.mutate(chosen.plan)} disabled={change.isPending}>
                            {change.isPending ? 'Trocando…' : 'Confirmar a troca'}
                        </Button>
                        <Button variant="outline" onClick={() => setTarget(null)} disabled={change.isPending}>
                            Voltar
                        </Button>
                    </div>
                    {change.isError ? <p role="alert">{change.error.message}</p> : null}
                </div>
            ) : null}
        </Card>
    );
}

const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** O resultado da troca, pelo `effectiveAt` que o servidor devolveu. */
function doneText(done: PlanChange): string {
    const name = PLAN_NAMES[done.plan];
    if (!done.changed) return `Sua assinatura já é do plano ${name}. Nada mudou.`;
    const when = new Date(done.effectiveAt);
    // Subir vale "agora" no relógio do servidor; a folga evita chamar de agendada uma troca que já vale.
    return when.getTime() > Date.now() + CLOCK_SKEW_MS
        ? `Troca agendada: o plano ${name} vale a partir de ${DATE.format(when)}.`
        : `Pronto: o plano ${name} já vale.`;
}

/**
 * O aviso de clientes acima do limite (DEV-0246): com mais clientes ativos que o plano novo permite, ficam travadas a
 * criação, a edição e a publicação de fichas e planos alimentares. Sem a contagem, o aviso fala do limite em geral.
 */
function OverLimitWarning({
    option,
    activeClients,
    when,
}: {
    option: PlanOption;
    activeClients?: number;
    when: Date | null;
}) {
    const terms = useProfessionalTerms();
    const max = option.maxActiveClients;
    if (max == null) return null;
    const locks =
        'você não cria, edita nem publica fichas de treino e planos alimentares até voltar ao limite.';
    const from = when ? `A partir de ${DATE.format(when)}` : 'Desde a troca';
    if (activeClients === undefined) {
        return (
            <Alert tone="attention" role="alert">
                O plano {PLAN_NAMES[option.plan]} permite {max}{' '}
                {max === 1 ? `${terms.one} ativo` : `${terms.many} ativos`}. Se você tiver mais que isso,{' '}
                {locks}
            </Alert>
        );
    }
    if (activeClients <= max) return null;
    return (
        <Alert tone="attention" role="alert">
            Você tem {activeClients} {terms.many} ativos, e o plano {PLAN_NAMES[option.plan]} permite {max}.{' '}
            {from}, {locks}
        </Alert>
    );
}
