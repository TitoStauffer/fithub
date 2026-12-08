import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { useClientApi } from '@/features/clients/useClientApi';
import { DATE, MONEY } from '@/features/subscription/subscription';
import { cancelPlus, fetchMyPlus, startPlusCheckout, type ClientPlus, type PlusCycle } from '@/lib/api';
import { config } from '@/lib/config';

const plusKey = ['client', 'plus'] as const;
const entitlementKey = ['client', 'entitlement'] as const;

const CYCLE_NAMES: Record<PlusCycle, string> = { MONTHLY: 'mensal', YEARLY: 'anual' };
const PER: Record<PlusCycle, string> = { MONTHLY: 'por mês', YEARLY: 'por ano' };
const BADGE = 'inline-block rounded-full px-2 py-0.5 text-xs font-medium';

function day(instant: string): string {
    return DATE.format(new Date(instant));
}

/**
 * O Plus do cliente na web (DEV-0303, PRD seção 9.2; decisão do Tito em 07/12/2026): o estado, a assinatura mensal ou
 * anual pelo checkout do Asaas e o cancelamento. O app não leva link nem preço para cá (regra das lojas). Na volta do
 * checkout, o aviso só diz o que aconteceu: quem confirma o pagamento é o webhook do Asaas, e o estado é lido de novo.
 */
export function PlusPage() {
    const apiFetch = useApiFetch();
    const clientApi = useClientApi();
    const [search] = useSearchParams();
    const back = search.get('retorno');
    const notice = useRef<HTMLDivElement>(null);
    const [cancelled, setCancelled] = useState<ClientPlus | null>(null);
    const done = useRef<HTMLDivElement>(null);

    const plus = useQuery({ queryKey: plusKey, queryFn: () => fetchMyPlus(apiFetch, config.accountApiUrl) });
    // O vínculo vem do client-service; se ele falhar, a página segue sem o aviso.
    const entitlement = useQuery({ queryKey: entitlementKey, queryFn: () => clientApi.myEntitlement() });
    const linkedUntil = entitlement.data?.linkedUntil ?? null;

    // A volta do Asaas é uma página nova: o estado já é lido do zero, e o aviso recebe o foco.
    useEffect(() => {
        if (back === 'sucesso' || back === 'cancelado') notice.current?.focus();
    }, [back]);

    useEffect(() => {
        if (cancelled) done.current?.focus();
    }, [cancelled]);

    return (
        <section className="space-y-4" aria-labelledby="plus-titulo">
            <h2 id="plus-titulo" className="text-2xl font-bold">
                FitHub Plus
            </h2>

            {back === 'sucesso' ? (
                <Alert ref={notice} tabIndex={-1} role="status" tone="attention">
                    Pagamento enviado. A confirmação chega do Asaas em instantes; atualize o estado para ver o
                    Plus.
                </Alert>
            ) : null}
            {back === 'cancelado' ? (
                <Alert ref={notice} tabIndex={-1} role="status" tone="info">
                    Pagamento cancelado. Nada foi cobrado.
                </Alert>
            ) : null}

            {linkedUntil ? (
                <Alert tone="attention">
                    Você tem acompanhamento ativo até {DATE.format(new Date(`${linkedUntil}T12:00:00Z`))}: o
                    seu profissional já cobre tudo o que o Plus libera.
                    {plus.data?.renewingCycle
                        ? ' Se não quiser pagar pelos dois, cancele a assinatura do Plus abaixo.'
                        : null}
                </Alert>
            ) : null}

            {cancelled ? (
                <Alert ref={done} tabIndex={-1} role="status" tone="info">
                    Pronto: a assinatura foi cancelada e nada mais é cobrado.
                    {cancelled.active && cancelled.paidUntil
                        ? ` O Plus vale até ${day(cancelled.paidUntil)}.`
                        : null}
                </Alert>
            ) : null}

            {plus.isPending ? <p>Carregando o Plus…</p> : null}
            {plus.isError ? (
                <div role="alert" className="space-y-2">
                    <p>Não foi possível carregar o Plus. {plus.error.message}</p>
                    <Button variant="outline" size="sm" onClick={() => void plus.refetch()}>
                        Tentar de novo
                    </Button>
                </div>
            ) : null}

            {plus.data ? (
                <>
                    <Card className="max-w-xl space-y-4">
                        <span className={`${BADGE} bg-accent text-accent-foreground`}>
                            {plus.data.active ? 'Plus' : 'Grátis'}
                        </span>
                        <PlusStatus plus={plus.data} />
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void plus.refetch()}
                            disabled={plus.isFetching}
                        >
                            Atualizar o estado
                        </Button>
                    </Card>
                    {plus.data.renewingCycle ? (
                        <CancelCard plus={plus.data} onCancelled={setCancelled} />
                    ) : plus.data.active ? null : (
                        <CheckoutCard plus={plus.data} />
                    )}
                </>
            ) : null}
        </section>
    );
}

/** O estado em texto, nunca só pela etiqueta. */
function PlusStatus({ plus }: { plus: ClientPlus }) {
    let text: string;
    if (plus.active && plus.paidUntil && plus.renewingCycle) {
        text = `Plus ativo até ${day(plus.paidUntil)}, renovando no plano ${CYCLE_NAMES[plus.renewingCycle]}.`;
    } else if (plus.active && plus.paidUntil) {
        text = `Plus ativo até ${day(plus.paidUntil)}. A assinatura foi cancelada: o Plus não renova.`;
    } else if (plus.renewingCycle) {
        text = `Assinatura ${CYCLE_NAMES[plus.renewingCycle]} em andamento: o Plus começa quando o Asaas confirmar o pagamento.`;
    } else if (plus.paidUntil) {
        text = `Você está no plano grátis. O seu Plus terminou em ${day(plus.paidUntil)}.`;
    } else {
        text = 'Você está no plano grátis.';
    }
    return (
        <p>
            <span className="font-medium">Estado:</span> {text}
        </p>
    );
}

/** A escolha do ciclo, com os preços da API, e o checkout hospedado do Asaas (só cartão). */
function CheckoutCard({ plus }: { plus: ClientPlus }) {
    const apiFetch = useApiFetch();
    const checkout = useMutation({
        mutationFn: (cycle: PlusCycle) => startPlusCheckout(apiFetch, config.accountApiUrl, cycle),
        onSuccess: (created) => window.location.assign(created.checkoutUrl),
    });
    return (
        <Card className="max-w-xl space-y-3">
            <h3 className="text-lg font-semibold">Assinar o Plus</h3>
            <p className="text-muted-foreground">
                O pagamento é com cartão de crédito, na página do Asaas, e renova sozinho até você cancelar.
            </p>
            <ul className="space-y-2">
                {plus.prices.map((option) => (
                    <li key={option.cycle}>
                        <Button onClick={() => checkout.mutate(option.cycle)} disabled={checkout.isPending}>
                            Assinar o Plus {CYCLE_NAMES[option.cycle]} por {MONEY.format(option.price)}{' '}
                            {PER[option.cycle]}
                        </Button>
                    </li>
                ))}
            </ul>
            {checkout.isError ? <p role="alert">{checkout.error.message}</p> : null}
        </Card>
    );
}

/** O cancelamento, com confirmação: a assinatura sai do Asaas, e o período pago continua. */
function CancelCard({ plus, onCancelled }: { plus: ClientPlus; onCancelled: (plus: ClientPlus) => void }) {
    const apiFetch = useApiFetch();
    const queryClient = useQueryClient();
    const [confirming, setConfirming] = useState(false);
    const panel = useRef<HTMLDivElement>(null);
    const cancel = useMutation({
        mutationFn: () => cancelPlus(apiFetch, config.accountApiUrl),
        onSuccess: (state) => {
            queryClient.setQueryData(plusKey, state);
            onCancelled(state);
        },
    });

    useEffect(() => {
        if (confirming) panel.current?.focus();
    }, [confirming]);

    return (
        <Card className="max-w-xl space-y-3">
            <h3 className="text-lg font-semibold">Cancelar a assinatura</h3>
            {confirming ? (
                <div
                    ref={panel}
                    tabIndex={-1}
                    role="group"
                    aria-labelledby="cancelar-titulo"
                    className="space-y-3 rounded-md border border-border p-4"
                >
                    <h4 id="cancelar-titulo" className="font-semibold">
                        Cancelar a assinatura do Plus?
                    </h4>
                    <p>
                        Nada mais é cobrado.
                        {plus.active && plus.paidUntil
                            ? ` O Plus continua valendo até ${day(plus.paidUntil)}.`
                            : ' O Plus não começa.'}
                    </p>
                    <div className="flex gap-2">
                        <Button onClick={() => cancel.mutate()} disabled={cancel.isPending}>
                            {cancel.isPending ? 'Cancelando…' : 'Confirmar o cancelamento'}
                        </Button>
                        <Button
                            variant="outline"
                            onClick={() => setConfirming(false)}
                            disabled={cancel.isPending}
                        >
                            Voltar
                        </Button>
                    </div>
                    {cancel.isError ? <p role="alert">{cancel.error.message}</p> : null}
                </div>
            ) : (
                <Button variant="outline" onClick={() => setConfirming(true)}>
                    Cancelar a assinatura
                </Button>
            )}
        </Card>
    );
}
