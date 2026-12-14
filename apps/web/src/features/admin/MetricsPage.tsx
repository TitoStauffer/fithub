import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { Alert } from '@/components/ui/alert';
import { Card, CardTitle } from '@/components/ui/card';
import { Table, TableCell, TableHead, TableRow } from '@/components/ui/table';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { messageOf } from '@/features/clients/messages';
import { MONEY } from '@/features/subscription/subscription';
import { config } from '@/lib/config';

import { fetchAccountMetrics, fetchClientMetrics, type AccountMonth } from './adminMetricsApi';

const MONTH_NAMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "2026-11" vira "nov/2026". */
function monthLabel(month: string | undefined): string {
    const [year, number] = (month ?? '').split('-');
    return `${MONTH_NAMES[Number(number) - 1] ?? ''}/${year ?? ''}`;
}

const count = (value: number | undefined) => (value ?? 0).toLocaleString('pt-BR');
const money = (value: number | undefined) => MONEY.format(value ?? 0);

/**
 * Números do negócio do admin (DEV-0329, FR-75, ADR-021): cada serviço manda só contagens e somas do que é dele, e a
 * tela junta os dois. Os ativos são os que acessaram o app ou a web nos últimos 30 dias; os meses são do calendário de
 * São Paulo, e o atual ainda está em curso.
 */
export function MetricsPage() {
    const apiFetch = useApiFetch();
    const account = useQuery({
        queryKey: ['admin', 'metrics', 'account'],
        queryFn: () => fetchAccountMetrics(apiFetch, config.accountApiUrl),
        retry: false,
    });
    const clients = useQuery({
        queryKey: ['admin', 'metrics', 'client'],
        queryFn: () => fetchClientMetrics(apiFetch, config.clientApiUrl),
        retry: false,
    });

    const months = account.data?.months ?? [];
    const current = months.at(-1);
    const previous = months.at(-2);
    const subscriptions = account.data?.subscriptions;
    const clientMonths = clients.data?.months ?? [];
    const newClientsByMonth = new Map(clientMonths.map((month) => [month.month, month.newClients]));
    const newClients = (month: string | undefined) =>
        clients.data ? count(newClientsByMonth.get(month) ?? 0) : '—';
    // A tabela segue os meses do account-service; se ele falhar, os do client-service, e os clientes novos
    // continuam na tela.
    const accountByMonth = new Map(months.map((month) => [month.month, month]));
    const tableMonths = (months.length > 0 ? months : clientMonths).map((month) => month.month);
    const fromAccount = (month: string | undefined, cell: (row: AccountMonth) => string) => {
        const row = accountByMonth.get(month);
        return row ? cell(row) : '—';
    };

    return (
        <section className="space-y-6">
            <div>
                <p className="text-sm text-muted-foreground">Administração</p>
                <h2 className="text-2xl font-bold">Números</h2>
                <p className="text-sm text-muted-foreground">
                    Só contagens e somas, sem dado de pessoa. Ativo é quem acessou o app ou a web nos últimos
                    30 dias.
                </p>
            </div>
            {account.isPending || clients.isPending ? <p role="status">Carregando os números…</p> : null}
            {account.isError ? (
                <Alert>Números de contas e assinaturas: {messageOf(account.error)}</Alert>
            ) : null}
            {clients.isError ? (
                <Alert>Números de clientes e vínculos: {messageOf(clients.error)}</Alert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {account.data || clients.data ? (
                    <MetricCard
                        title="Profissionais"
                        value={account.data ? count(account.data.professionals) : '—'}
                    >
                        {clients.data ? <li>{count(clients.data.activeProfessionals)} ativos</li> : null}
                        {subscriptions ? (
                            <li>
                                {count((subscriptions.professional ?? 0) + (subscriptions.unlimited ?? 0))}{' '}
                                pagantes
                            </li>
                        ) : null}
                    </MetricCard>
                ) : null}
                {clients.data || account.data ? (
                    <MetricCard title="Clientes" value={clients.data ? count(clients.data.clients) : '—'}>
                        {clients.data ? <li>{count(clients.data.activeClients)} ativos</li> : null}
                        {subscriptions ? <li>{count(subscriptions.plus)} com o Plus pago</li> : null}
                    </MetricCard>
                ) : null}
                {clients.data ? (
                    <MetricCard
                        title="Vínculos ativos"
                        value={count(
                            (clients.data.activeLinks?.personalTrainer ?? 0) +
                                (clients.data.activeLinks?.nutritionist ?? 0),
                        )}
                    >
                        <li>{count(clients.data.activeLinks?.personalTrainer)} com personal</li>
                        <li>{count(clients.data.activeLinks?.nutritionist)} com nutricionista</li>
                    </MetricCard>
                ) : null}
                {subscriptions ? (
                    <MetricCard
                        title="Assinaturas por plano"
                        value={count(
                            (subscriptions.professional ?? 0) +
                                (subscriptions.unlimited ?? 0) +
                                (subscriptions.plus ?? 0),
                        )}
                        unit="pagas"
                    >
                        <li>Início (grátis): {count(subscriptions.start)}</li>
                        <li>Profissional: {count(subscriptions.professional)}</li>
                        <li>Ilimitado: {count(subscriptions.unlimited)}</li>
                        <li>Plus do cliente: {count(subscriptions.plus)}</li>
                    </MetricCard>
                ) : null}
                {current ? (
                    <MetricCard
                        title="Receita confirmada"
                        value={money(current.revenue)}
                        unit={`em ${monthLabel(current.month)}`}
                    >
                        <li>
                            {money(previous?.revenue)} em {monthLabel(previous?.month)}
                        </li>
                    </MetricCard>
                ) : null}
                {current ? (
                    <MetricCard
                        title="Cancelamentos"
                        value={count(current.cancellations)}
                        unit={`em ${monthLabel(current.month)}`}
                    >
                        <li>
                            {count(previous?.cancellations)} em {monthLabel(previous?.month)}
                        </li>
                    </MetricCard>
                ) : null}
            </div>

            {tableMonths.length > 0 ? (
                <section className="space-y-4">
                    <h3 className="text-lg font-semibold">Últimos 12 meses</h3>
                    {/* Os gráficos são do account-service: sem ele, fica só a tabela, com os clientes novos. */}
                    {months.length > 0 ? (
                        <>
                            <p className="sr-only">
                                Os mesmos números dos gráficos estão na tabela a seguir.
                            </p>
                            <div className="grid gap-4 lg:grid-cols-3">
                                <MonthlyBars
                                    title="Contas novas"
                                    months={months}
                                    value={(month) =>
                                        (month.newProfessionals ?? 0) +
                                        (newClientsByMonth.get(month.month) ?? 0)
                                    }
                                    format={count}
                                />
                                <MonthlyBars
                                    title="Assinaturas novas"
                                    months={months}
                                    value={(month) => month.newSubscriptions ?? 0}
                                    format={count}
                                />
                                <MonthlyBars
                                    title="Receita"
                                    months={months}
                                    value={(month) => month.revenue ?? 0}
                                    format={money}
                                />
                            </div>
                        </>
                    ) : null}
                    <Table aria-label="Evolução mensal">
                        <thead>
                            <tr>
                                <TableHead>Mês</TableHead>
                                <TableHead>Profissionais novos</TableHead>
                                <TableHead>Clientes novos</TableHead>
                                <TableHead>Assinaturas novas</TableHead>
                                <TableHead>Receita</TableHead>
                                <TableHead>Conversões para pago</TableHead>
                                <TableHead>Conversões para o Plus</TableHead>
                                <TableHead>Cancelamentos</TableHead>
                            </tr>
                        </thead>
                        <tbody>
                            {tableMonths.map((month, index) => (
                                <TableRow key={month}>
                                    <TableCell>
                                        {monthLabel(month)}
                                        {index === tableMonths.length - 1 ? ' (em curso)' : ''}
                                    </TableCell>
                                    <TableCell>
                                        {fromAccount(month, (row) => count(row.newProfessionals))}
                                    </TableCell>
                                    <TableCell>{newClients(month)}</TableCell>
                                    <TableCell>
                                        {fromAccount(month, (row) => count(row.newSubscriptions))}
                                    </TableCell>
                                    <TableCell>{fromAccount(month, (row) => money(row.revenue))}</TableCell>
                                    <TableCell>
                                        {fromAccount(month, (row) => count(row.professionalConversions))}
                                    </TableCell>
                                    <TableCell>
                                        {fromAccount(month, (row) => count(row.plusConversions))}
                                    </TableCell>
                                    <TableCell>
                                        {fromAccount(month, (row) => count(row.cancellations))}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </tbody>
                    </Table>
                </section>
            ) : null}
        </section>
    );
}

function MetricCard({
    title,
    value,
    unit,
    children,
}: {
    title: string;
    value: string;
    unit?: string;
    children?: ReactNode;
}) {
    return (
        <Card className="space-y-2" aria-label={title}>
            <CardTitle>{title}</CardTitle>
            <p>
                <span className="text-3xl font-bold">{value}</span>
                {unit ? <span className="text-sm text-muted-foreground"> {unit}</span> : null}
            </p>
            <ul className="space-y-1 text-sm text-muted-foreground">{children}</ul>
        </Card>
    );
}

/**
 * Barras simples, em CSS, de um número por mês. São só a figura: os leitores de tela leem a tabela, que tem os mesmos
 * números.
 */
function MonthlyBars({
    title,
    months,
    value,
    format,
}: {
    title: string;
    months: AccountMonth[];
    value: (month: AccountMonth) => number;
    format: (value: number) => string;
}) {
    const values = months.map(value);
    const max = Math.max(0, ...values);
    return (
        <Card className="space-y-3 p-4" aria-hidden="true">
            <p className="text-sm font-semibold">{title}</p>
            <div className="flex h-28 items-end gap-1">
                {months.map((month, index) => {
                    const amount = values[index] ?? 0;
                    return (
                        <div
                            key={month.month}
                            className="flex-1 rounded-t-sm bg-primary"
                            style={{
                                height: max > 0 && amount > 0 ? `max(2px, ${(amount / max) * 100}%)` : '0',
                            }}
                            title={`${monthLabel(month.month)}: ${format(amount)}`}
                        />
                    );
                })}
            </div>
            <div className="flex gap-1 text-[10px] text-muted-foreground">
                {months.map((month) => (
                    <span key={month.month} className="flex-1 text-center">
                        {monthLabel(month.month).slice(0, 1)}
                    </span>
                ))}
            </div>
        </Card>
    );
}
