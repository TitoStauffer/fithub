import { useQueries, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/authContext';
import { formatDay, followUpStatus, isoDay } from '@/features/clients/followUp';
import { activityOf, DEFAULT_INACTIVE_DAYS, latestActivity } from '@/features/clients/inactivity';
import { CLIENTS_KEY, INVITATIONS_KEY, useClientApi } from '@/features/clients/useClientApi';
import { useTrainingApi } from '@/features/exercises/useTrainingApi';
import { useNutritionApi } from '@/features/foods/useNutritionApi';

import { averagePercent, linkedPercent, uniqueClients, weekStart } from './homeRules';

const PERCENT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const UNAVAILABLE = 'Indisponível agora';

/** Um indicador da home: o número grande, a linha de contexto e o link para a tela do detalhe. */
function Indicator({
    label,
    to,
    value,
    note,
}: {
    label: string;
    to: string;
    value: ReactNode;
    note: string;
}) {
    return (
        <li>
            <Link
                to={to}
                className="flex h-full flex-col gap-1 rounded-lg border border-border bg-card p-4 text-foreground no-underline hover:bg-accent/40"
            >
                <span className="text-sm text-muted-foreground">{label}</span>
                <span className="text-[28px] font-bold">{value}</span>
                <span className="text-sm text-muted-foreground">{note}</span>
            </Link>
        </li>
    );
}

const today = (now: Date) => {
    const text = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    return text.charAt(0).toUpperCase() + text.slice(1);
};

/**
 * Home do profissional (DEV-0259): os indicadores dos clientes (ativos e o total, convites pendentes, acompanhamentos
 * que vencem em 7 dias, adesão média da semana e sem registro há mais de 7 dias), os atalhos para convidar e para a
 * lista, e as listas de quem vence e de quem está parado. Cada número vem da API do serviço dono, que só devolve
 * vínculo ativo; o que um serviço não responder aparece como indisponível, sem travar o resto.
 */
export function HomePage({ now = new Date() }: { now?: Date }) {
    const { user } = useAuth();
    const clientApi = useClientApi();
    const training = useTrainingApi();
    const nutrition = useNutritionApi();
    const personal = user?.roles.includes('personal') ?? false;
    const nutritionist = user?.roles.includes('nutritionist') ?? false;
    const day = isoDay(now);
    const from = weekStart(now);

    const clients = useQuery({ queryKey: CLIENTS_KEY, queryFn: () => clientApi.listClients() });
    const invitations = useQuery({ queryKey: INVITATIONS_KEY, queryFn: () => clientApi.listInvitations() });
    const trainingActivity = useQuery({
        queryKey: ['personal', 'clients', 'activity'],
        queryFn: () => training.clientsActivity(),
        enabled: personal,
    });
    const dietActivity = useQuery({
        queryKey: ['nutritionist', 'clients', 'activity'],
        queryFn: () => nutrition.patientsActivity(),
        enabled: nutritionist,
    });

    // A lista traz um item por vínculo: quem é personal e nutricionista do mesmo cliente tem dois. Os números e a adesão
    // contam pessoas; os acompanhamentos que vencem continuam por vínculo, porque cada um tem a própria data.
    const activeLinks = (clients.data ?? []).filter((client) => !client.expired);
    const active = uniqueClients(activeLinks);
    // A adesão da semana sai cliente a cliente até existir a leitura em lote (DEV-0279).
    const adherence = useQueries({
        queries: active.map((client) => ({
            queryKey: [
                'professional',
                'client',
                client.clientId,
                'week-adherence',
                from,
                personal,
                nutritionist,
            ],
            // O vínculo pode ser de um serviço só: quem é personal e nutricionista lê o treino e, sem percentual lá
            // (inclusive o 404 de quem é só paciente), a dieta.
            queryFn: async () => {
                const id = client.clientId ?? '';
                const fromTraining = personal
                    ? await linkedPercent(() => training.clientProgress(id, from))
                    : null;
                if (fromTraining !== null || !nutritionist) return fromTraining;
                return linkedPercent(() => nutrition.clientDietProgress(id, from));
            },
            enabled: personal || nutritionist,
            retry: false,
        })),
    });

    const expiring = activeLinks
        .map((client) => ({ client, status: followUpStatus(client.followUpUntil ?? '', false, day) }))
        .filter(({ status }) => status.kind === 'ending');
    const activityFailed = (personal && trainingActivity.isError) || (nutritionist && dietActivity.isError);
    const activityReady =
        (!personal || trainingActivity.isSuccess) && (!nutritionist || dietActivity.isSuccess);
    const latest = latestActivity([trainingActivity.data ?? [], dietActivity.data ?? []]);
    const idle = active
        .map((client) => ({
            client,
            activity: activityOf(latest.get(client.clientId ?? ''), now, DEFAULT_INACTIVE_DAYS),
        }))
        .filter(({ activity }) => activity.kind !== 'active');
    const pending = (invitations.data ?? []).filter((invitation) => invitation.state === 'PENDING');
    // O que a adesão lê: a ficha (personal), o plano (nutricionista) ou os dois.
    const published =
        personal && nutritionist
            ? 'ficha ou plano publicado'
            : personal
              ? 'ficha publicada'
              : 'plano publicado';
    const week = averagePercent(adherence.map((query) => query.data));
    const adherenceReady = clients.isSuccess && adherence.every((query) => !query.isPending);
    const adherenceFailed = adherence.some((query) => query.isError);
    const firstName = (user?.name ?? '').split(' ')[0] ?? '';

    return (
        <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="text-sm text-muted-foreground">{today(now)}</p>
                    <h3 className="text-[28px] font-bold">{firstName ? `Olá, ${firstName}` : 'Olá'}</h3>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button asChild>
                        <Link to="/app/convites" className="no-underline">
                            Convidar cliente
                        </Link>
                    </Button>
                    <Button asChild variant="outline">
                        <Link to="/app/clientes" className="no-underline">
                            Ver clientes
                        </Link>
                    </Button>
                </div>
            </div>

            <ul
                aria-label="Indicadores"
                className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4"
            >
                <Indicator
                    label="Clientes ativos"
                    to="/app/clientes"
                    value={clients.isError ? '—' : clients.isPending ? '…' : active.length}
                    note={
                        clients.isError
                            ? UNAVAILABLE
                            : clients.isPending
                              ? 'Carregando…'
                              : `de ${uniqueClients(clients.data).length} vinculados`
                    }
                />
                <Indicator
                    label="Convites pendentes"
                    to="/app/convites"
                    value={invitations.isError ? '—' : invitations.isPending ? '…' : pending.length}
                    note={
                        invitations.isError
                            ? UNAVAILABLE
                            : invitations.isPending
                              ? 'Carregando…'
                              : 'aguardando aceite'
                    }
                />
                <Indicator
                    label="Vencem em 7 dias"
                    to="/app/clientes"
                    value={clients.isError ? '—' : clients.isPending ? '…' : expiring.length}
                    note={
                        clients.isError
                            ? UNAVAILABLE
                            : clients.isPending
                              ? 'Carregando…'
                              : 'acompanhamentos para renovar'
                    }
                />
                <Indicator
                    label="Adesão média da semana"
                    to="/app/clientes"
                    value={
                        adherenceFailed || clients.isError
                            ? '—'
                            : !adherenceReady
                              ? '…'
                              : week.percent === undefined
                                ? '—'
                                : `${PERCENT.format(week.percent)}%`
                    }
                    note={
                        adherenceFailed || clients.isError
                            ? UNAVAILABLE
                            : !adherenceReady
                              ? 'Carregando…'
                              : week.percent === undefined
                                ? `Nenhum cliente com ${published} na semana`
                                : `média de ${week.count} ${week.count === 1 ? 'cliente' : 'clientes'} nos últimos 7 dias`
                    }
                />
                <Indicator
                    label={`Sem registro há mais de ${DEFAULT_INACTIVE_DAYS} dias`}
                    to={`/app/clientes?inativos=${DEFAULT_INACTIVE_DAYS}`}
                    value={
                        clients.isError || activityFailed
                            ? '—'
                            : !activityReady || clients.isPending
                              ? '…'
                              : idle.length
                    }
                    note={
                        clients.isError || activityFailed
                            ? UNAVAILABLE
                            : !activityReady || clients.isPending
                              ? 'Carregando…'
                              : 'entre os clientes ativos'
                    }
                />
            </ul>

            <div className="grid grid-cols-[repeat(auto-fit,minmax(20rem,1fr))] gap-4">
                <section
                    aria-label="Acompanhamentos que vencem em 7 dias"
                    className="space-y-2 rounded-lg border border-border bg-card p-4"
                >
                    <h4 className="text-lg font-bold">Acompanhamentos que vencem em 7 dias</h4>
                    {clients.isError ? <p className="text-sm text-muted-foreground">{UNAVAILABLE}</p> : null}
                    {clients.isSuccess && expiring.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                            Nenhum acompanhamento vence nos próximos 7 dias.
                        </p>
                    ) : null}
                    <ul>
                        {expiring.map(({ client }) => (
                            <li
                                key={client.linkId}
                                className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2"
                            >
                                <span className="font-semibold">{client.clientName}</span>
                                <span className="text-sm text-muted-foreground">
                                    até {formatDay(client.followUpUntil ?? '')}
                                </span>
                                <Link
                                    to="/app/clientes"
                                    aria-label={`Renovar o acompanhamento de ${client.clientName ?? ''}`}
                                    className="text-sm font-bold"
                                >
                                    Renovar
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
                <section
                    aria-label={`Sem registro há mais de ${DEFAULT_INACTIVE_DAYS} dias`}
                    className="space-y-2 rounded-lg border border-border bg-card p-4"
                >
                    <h4 className="text-lg font-bold">
                        Sem registro há mais de {DEFAULT_INACTIVE_DAYS} dias
                    </h4>
                    {clients.isError || activityFailed ? (
                        <p className="text-sm text-muted-foreground">{UNAVAILABLE}</p>
                    ) : null}
                    {clients.isSuccess && activityReady && idle.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                            Todos os clientes ativos registraram nos últimos 7 dias.
                        </p>
                    ) : null}
                    {activityReady && !activityFailed ? (
                        <ul>
                            {idle.map(({ client, activity }) => (
                                <li
                                    key={client.clientId}
                                    className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2"
                                >
                                    <Link
                                        to={`/app/clientes/${client.clientId ?? ''}`}
                                        className="font-semibold"
                                    >
                                        {client.clientName}
                                    </Link>
                                    <span className="text-sm text-muted-foreground">
                                        {activity.kind === 'none'
                                            ? 'nenhum registro ainda'
                                            : `há ${activity.kind === 'inactive' ? activity.days : 0} dias`}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    ) : null}
                </section>
            </div>
        </section>
    );
}
