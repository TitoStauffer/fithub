import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import { Alert } from '@/components/ui/alert';
import { Card, CardTitle } from '@/components/ui/card';
import { Label, NumberInput } from '@/components/ui/field';
import { Table, TableCell, TableHead, TableRow } from '@/components/ui/table';
import { useAuth } from '@/features/auth/authContext';
import { useProfessionalTerms } from '@/features/auth/professionalTerms';
import { useTrainingApi } from '@/features/exercises/useTrainingApi';
import { useNutritionApi } from '@/features/foods/useNutritionApi';

import { activityOf, inactiveThreshold, latestActivity, parseThreshold, type Activity } from './inactivity';
import { FollowUpActions } from './FollowUpActions';
import { formatDay, followUpStatus, isoDay, type FollowUpStatus } from './followUp';
import { messageOf } from './messages';
import { CLIENTS_KEY, useClientApi } from './useClientApi';

function activityText(activity: Activity): string {
    if (activity.kind === 'none') return 'Sem atividade registrada';
    if (activity.kind === 'inactive') return `Inativo há ${activity.days} dias`;
    return `Última atividade em ${new Date(activity.lastActivityAt).toLocaleDateString('pt-BR')}`;
}

function followUpText(status: FollowUpStatus): string | undefined {
    if (status.kind === 'expired') return 'Vencido';
    if (status.kind === 'ending') {
        if (status.days === 0) return 'Vence hoje';
        return status.days === 1 ? 'Vence amanhã' : `Vence em ${status.days} dias`;
    }
    return undefined;
}

/**
 * Clientes com vínculo ativo do profissional (DEV-0043). A lista vem da API, que só devolve os vinculados. Cada
 * cliente traz a última atividade (DEV-0097, FR-59): treino finalizado para o personal, refeição registrada para a
 * nutricionista. Quem passa do limite de dias (na URL, `?inativos=`) aparece sinalizado. A data do acompanhamento
 * (DEV-0225) mostra quem vence em até 7 dias e quem está vencido, com renovar e encerrar na própria linha.
 */
export function ClientsPage({ now = new Date() }: { now?: Date }) {
    const api = useClientApi();
    const training = useTrainingApi();
    const nutrition = useNutritionApi();
    const { user } = useAuth();
    const terms = useProfessionalTerms();
    const personal = user?.roles.includes('personal') ?? false;
    const nutritionist = user?.roles.includes('nutritionist') ?? false;
    const location = useLocation();
    const notice = (location.state as { notice?: string } | null)?.notice;
    const [params, setParams] = useSearchParams();
    const threshold = inactiveThreshold(params.get('inativos'));
    // O campo guarda o que está sendo digitado; a URL só recebe um limite válido (apagar para digitar não volta a 7).
    const [draft, setDraft] = useState(String(threshold));
    // A URL pode mudar na mesma rota (voltar no navegador, link para `?inativos=14`): o campo acompanha o limite novo.
    // Ajuste durante a renderização, sem efeito, para o campo nunca mostrar um limite que a lista não usa (DEV-0159).
    const [shownThreshold, setShownThreshold] = useState(threshold);
    if (threshold !== shownThreshold) {
        setShownThreshold(threshold);
        setDraft(String(threshold));
    }
    const [onlyInactive, setOnlyInactive] = useState(false);
    const today = isoDay(now);

    const clients = useQuery({ queryKey: CLIENTS_KEY, queryFn: () => api.listClients() });
    const trainingActivity = useQuery({
        queryKey: ['personal', 'clients', 'activity'],
        queryFn: () => training.clientsActivity(),
        enabled: personal,
        retry: false,
    });
    const dietActivity = useQuery({
        queryKey: ['nutritionist', 'clients', 'activity'],
        queryFn: () => nutrition.patientsActivity(),
        enabled: nutritionist,
        retry: false,
    });
    // A sinalização só aparece com a atividade de todos os papéis lida: sem ela, ninguém é marcado à toa.
    const activityReady =
        (!personal || trainingActivity.isSuccess) && (!nutritionist || dietActivity.isSuccess);
    const activityError = trainingActivity.error ?? dietActivity.error;
    const latest = latestActivity([trainingActivity.data ?? [], dietActivity.data ?? []]);
    const rows = (clients.data ?? []).map((client) => ({
        client,
        activity: activityReady ? activityOf(latest.get(client.clientId ?? ''), now, threshold) : undefined,
    }));
    const visible = onlyInactive
        ? rows.filter((row) => row.activity && row.activity.kind !== 'active')
        : rows;

    return (
        <section className="space-y-4">
            <h3 className="text-2xl font-bold">{terms.Many}</h3>
            {notice ? (
                <p role="status" className="text-sm text-muted-foreground">
                    {notice}
                </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-6 text-sm">
                <Label className="flex items-center gap-2 font-medium">
                    Inativo depois de (dias)
                    <NumberInput
                        unit="dias"
                        className="w-28"
                        value={draft}
                        aria-invalid={parseThreshold(draft) === undefined}
                        onValueChange={(value) => {
                            setDraft(value);
                            const valid = parseThreshold(value);
                            if (valid === undefined) return;
                            const next = new URLSearchParams(params);
                            next.set('inativos', String(valid));
                            setParams(next, { replace: true });
                        }}
                    />
                </Label>
                <label className="flex items-center gap-2 font-medium">
                    <input
                        type="checkbox"
                        checked={onlyInactive}
                        onChange={(event) => setOnlyInactive(event.target.checked)}
                    />
                    Só os inativos
                </label>
            </div>
            {clients.isPending ? (
                <p role="status" className="text-muted-foreground">
                    Carregando…
                </p>
            ) : null}
            {clients.isError ? <Alert>{messageOf(clients.error)}</Alert> : null}
            {activityError ? (
                <Alert>Não foi possível ler a última atividade: {messageOf(activityError)}</Alert>
            ) : null}
            {clients.data && clients.data.length === 0 ? (
                <Card className="space-y-1 text-center">
                    <CardTitle>Nenhum {terms.one} vinculado ainda</CardTitle>
                    <p className="text-muted-foreground">
                        Convide pela aba Convites: quem aceitar aparece aqui.
                    </p>
                </Card>
            ) : null}
            {/* Só com a atividade lida: carregando ou com erro, a tela ainda não sabe se há inativos (DEV-0159). */}
            {activityReady && clients.data && clients.data.length > 0 && visible.length === 0 ? (
                <p className="text-muted-foreground">
                    Nenhum {terms.one} inativo há mais de {threshold} dias.
                </p>
            ) : null}
            {visible.length > 0 ? (
                <Table aria-label={`${terms.Many} vinculados`}>
                    <thead>
                        <tr>
                            <TableHead>{terms.One}</TableHead>
                            <TableHead>Vinculado desde</TableHead>
                            <TableHead>Última atividade</TableHead>
                            <TableHead>Acompanhamento até</TableHead>
                            <TableHead>Ações</TableHead>
                        </tr>
                    </thead>
                    <tbody>
                        {visible.map(({ client, activity }) => (
                            <TableRow key={client.linkId}>
                                <TableCell>
                                    <Link className="font-semibold" to={`/app/clientes/${client.clientId}`}>
                                        {client.clientName}
                                    </Link>
                                </TableCell>
                                <TableCell className="text-muted-foreground">
                                    {client.startedAt
                                        ? new Date(client.startedAt).toLocaleDateString('pt-BR')
                                        : ''}
                                </TableCell>
                                <TableCell>
                                    {activity ? (
                                        <span
                                            className={
                                                activity.kind === 'active'
                                                    ? 'text-muted-foreground'
                                                    : 'font-semibold text-destructive'
                                            }
                                        >
                                            {activityText(activity)}
                                        </span>
                                    ) : null}
                                </TableCell>
                                <TableCell>
                                    {client.followUpUntil ? (
                                        <FollowUpCell
                                            until={client.followUpUntil}
                                            status={followUpStatus(
                                                client.followUpUntil,
                                                client.expired ?? false,
                                                today,
                                            )}
                                        />
                                    ) : null}
                                </TableCell>
                                <TableCell>
                                    <FollowUpActions client={client} today={today} />
                                </TableCell>
                            </TableRow>
                        ))}
                    </tbody>
                </Table>
            ) : null}
        </section>
    );
}

function FollowUpCell({ until, status }: { until: string; status: FollowUpStatus }) {
    const flag = followUpText(status);
    return (
        <span className="flex flex-col">
            <span className={status.kind === 'expired' ? 'text-muted-foreground line-through' : undefined}>
                {formatDay(until)}
            </span>
            {flag ? (
                <span
                    className={
                        status.kind === 'expired'
                            ? 'font-semibold text-destructive'
                            : 'font-semibold text-accent-text'
                    }
                >
                    {flag}
                </span>
            ) : null}
        </span>
    );
}
