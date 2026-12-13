import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { messageOf } from '@/features/clients/messages';
import { HealthAccessError, type HealthPeriod, type HealthSummary } from '@/lib/healthApi';
import { cn } from '@/lib/utils';

import {
    activitiesByName,
    alertText,
    blockWhen,
    chartSummary,
    formatNumber,
    HEALTH_METRICS,
    healthBlock,
    syncText,
    type HealthBlock,
    type HealthMetric,
} from './healthFormat';
import { useHealthApi } from './useHealthApi';

/** Os períodos do resumo, na ordem do seletor; a semana é o padrão (e o único do cliente do grátis). */
const PERIODS: { id: HealthPeriod; label: string }[] = [
    { id: 'week', label: 'Semana' },
    { id: 'month', label: 'Mês' },
    { id: '12w', label: '12 semanas' },
];

/** Um aviso em cartão interno, lido como nota, sem interromper o leitor de tela. */
function Notice({ children }: { children: string }) {
    return (
        <p role="note" className="rounded-lg bg-background p-4 text-sm">
            {children}
        </p>
    );
}

/** O seletor segmentado do período: o escolhido cheio no destaque, como o "Como foi?" do app (DEV-0198). */
function PeriodChoice({
    period,
    onChange,
}: {
    period: HealthPeriod;
    onChange: (period: HealthPeriod) => void;
}) {
    return (
        <div
            role="group"
            aria-label="Período da saúde"
            className="inline-flex gap-1 rounded-full border border-border bg-card p-1"
        >
            {PERIODS.map((option) => {
                const chosen = option.id === period;
                return (
                    <button
                        key={option.id}
                        type="button"
                        aria-pressed={chosen}
                        onClick={() => onChange(option.id)}
                        className={cn(
                            'min-h-11 rounded-full px-4 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                            chosen
                                ? 'bg-primary text-primary-foreground'
                                : 'text-muted-foreground hover:bg-accent',
                        )}
                    >
                        {option.label}
                    </button>
                );
            })}
        </div>
    );
}

/**
 * Barras de uma métrica por dia (ou por semana), no destaque. O desenho é uma imagem com nome (`role="img"`), descrita
 * pelo resumo em texto logo abaixo. Dia sem dado fica tracejado na borda de controle, nunca como uma barra zero.
 */
function HealthBars({
    metric,
    summary,
    block,
}: {
    metric: HealthMetric;
    summary: HealthSummary;
    block: HealthBlock;
}) {
    const descriptionId = useId();
    const totals = summary.totals ?? [];
    const max = Math.max(0, ...totals.map((total) => metric.value(total) ?? 0));
    return (
        <figure className="space-y-2">
            <div
                role="img"
                aria-label={`${metric.label} por ${block}`}
                aria-describedby={descriptionId}
                className="flex h-20 items-end gap-0.5"
            >
                {totals.map((total, index) => {
                    const value = metric.value(total);
                    const when = blockWhen(total, block);
                    return value === undefined ? (
                        <span
                            key={index}
                            data-testid="health-bar-empty"
                            title={`${when}: sem dado`}
                            className="h-1 flex-1 rounded-sm border border-dashed border-input"
                        />
                    ) : (
                        <span
                            key={index}
                            data-testid="health-bar"
                            title={`${when}: ${metric.format(value)}`}
                            className="flex-1 rounded-t-sm bg-primary"
                            style={{ height: `${max > 0 ? Math.max(2, (value / max) * 100) : 2}%` }}
                        />
                    );
                })}
            </div>
            <p id={descriptionId} className="text-sm text-muted-foreground">
                {chartSummary(metric, summary, block)}
            </p>
        </figure>
    );
}

/** As médias de minutos por tipo de atividade, com o nome em português ("Corrida 35 min"). */
function ActivityTypes({ summary }: { summary: HealthSummary }) {
    const activities = activitiesByName(summary);
    return activities.length > 0 ? (
        <ul aria-label="Atividades por tipo" className="text-sm">
            {activities.map((activity) => (
                <li key={activity.name}>
                    {activity.name} {formatNumber(activity.minutes)} min
                </li>
            ))}
        </ul>
    ) : null;
}

function HealthSummaryView({ summary, now }: { summary: HealthSummary; now: Date }) {
    const block = healthBlock(summary);
    const alerts = (summary.alerts ?? [])
        .map((alert) => alertText(alert, summary.lastSyncedAt, now))
        .filter((text): text is string => text !== null);
    return (
        <>
            <p className="text-sm text-muted-foreground">{syncText(summary.lastSyncedAt, now)}</p>
            {alerts.length > 0 ? (
                <section aria-label="Avisos" className="space-y-2">
                    <ul className="space-y-2">
                        {alerts.map((text) => (
                            <li key={text}>
                                <Alert tone="attention">{text}</Alert>
                            </li>
                        ))}
                    </ul>
                    <p className="text-xs text-muted-foreground">
                        Os avisos comparam a última semana com as 4 semanas anteriores do próprio cliente. São
                        um ponto de conversa, não um diagnóstico.
                    </p>
                </section>
            ) : null}
            <ul
                aria-label="Métricas de saúde"
                className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-3"
            >
                {HEALTH_METRICS.map((metric) => {
                    const average = metric.average(summary);
                    const extra = metric.extra?.(summary);
                    return (
                        <li key={metric.key} className="flex flex-col gap-1 rounded-lg bg-background p-4">
                            <span className="text-sm text-muted-foreground">{metric.label}</span>
                            <span className="text-[22px] font-bold tabular-nums">
                                {average !== undefined ? metric.format(average) : '—'}
                            </span>
                            <span className="text-sm text-muted-foreground">
                                {average !== undefined ? `média ${metric.per}` : 'Sem dado no período.'}
                            </span>
                            {extra ? <span className="text-sm text-muted-foreground">{extra}</span> : null}
                            {metric.key === 'activities' ? <ActivityTypes summary={summary} /> : null}
                            <HealthBars metric={metric} summary={summary} block={block} />
                        </li>
                    );
                })}
            </ul>
        </>
    );
}

/**
 * O painel de saúde do cliente para o personal (DEV-0326), na evolução: o resumo do health-service por semana, mês ou
 * 12 semanas, com os avisos por regra, as médias de passos, distância, sono, calorias ativas, atividades (por tipo),
 * frequência cardíaca (média, mínima e máxima) e FC de repouso (DEV-0343), e o último envio do app. A API decide o
 * acesso: sem o aceite do cliente, o painel diz que ele não compartilhou (sem botão para pedir); no grátis, mês e 12
 * semanas trazem a explicação da API. Nada de nutrição aqui (BR-03).
 */
export function HealthPanel({ clientId, now = new Date() }: { clientId: string; now?: Date }) {
    const api = useHealthApi();
    const [period, setPeriod] = useState<HealthPeriod>('week');
    const summary = useQuery({
        queryKey: ['personal', 'client', clientId, 'health-summary', period],
        queryFn: () => api.clientSummary(clientId, period),
        retry: false,
    });
    const refusal = summary.error instanceof HealthAccessError ? summary.error : null;

    return (
        <div className="space-y-4">
            <h5 className="text-sm font-medium">Saúde</h5>
            {refusal?.kind === 'NOT_SHARED' ? (
                <Notice>
                    O cliente não compartilhou os dados de saúde com você. Quando ele ligar o compartilhamento
                    no app, o resumo aparece aqui.
                </Notice>
            ) : (
                <>
                    <PeriodChoice period={period} onChange={setPeriod} />
                    {summary.isPending ? <p role="status">Carregando os dados de saúde…</p> : null}
                    {refusal?.kind === 'FREE_PLAN_LIMIT' ? <Notice>{refusal.message}</Notice> : null}
                    {summary.isError && !refusal ? <Alert>{messageOf(summary.error)}</Alert> : null}
                    {summary.data ? <HealthSummaryView summary={summary.data} now={now} /> : null}
                </>
            )}
        </div>
    );
}
