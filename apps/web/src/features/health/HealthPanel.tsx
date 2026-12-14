import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';

import { Alert } from '@/components/ui/alert';
import { useProfessionalTerms } from '@/features/auth/professionalTerms';
import { messageOf } from '@/features/clients/messages';
import { HealthAccessError, type HealthAlert, type HealthPeriod, type HealthSummary } from '@/lib/healthApi';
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
    type ChartSeries,
    type HealthBlock,
    type HealthBucket,
    type HealthMetric,
} from './healthFormat';
import { useHealthApi } from './useHealthApi';

/** Os períodos do resumo, na ordem do seletor; a semana é o padrão (e o único do cliente do grátis). */
const PERIODS: { id: HealthPeriod; label: string }[] = [
    { id: 'week', label: 'Semana' },
    { id: 'month', label: 'Mês' },
    { id: '12w', label: '12 semanas' },
];

/** O aviso de quando a pessoa não ligou o compartilhamento dos dados de saúde para o profissional (termo: DEV-0356). */
function notSharedText(one: string): string {
    return `O ${one} não compartilhou os dados de saúde com você. Quando o compartilhamento for ligado no app, o resumo aparece aqui.`;
}

/** Um aviso em cartão interno, lido como nota, sem interromper o leitor de tela. */
export function Notice({ children }: { children: string }) {
    return (
        <p role="note" className="rounded-lg bg-background p-4 text-sm">
            {children}
        </p>
    );
}

/** O seletor segmentado do período: o escolhido cheio no destaque, como o "Como foi?" do app (DEV-0198). */
export function PeriodChoice({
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
 * Barras de uma série por dia (ou por semana), no destaque. O desenho é uma imagem com nome (`role="img"`), descrita
 * pelo resumo em texto logo abaixo. Dia sem dado fica tracejado na borda de controle, nunca como uma barra zero.
 */
export function HealthBars<T extends HealthBucket>({
    series,
    entries,
    block,
    summary,
}: {
    series: ChartSeries<T>;
    entries: T[];
    block: HealthBlock;
    /** O resumo em texto, que descreve o gráfico. */
    summary: string;
}) {
    const descriptionId = useId();
    const max = Math.max(0, ...entries.map((entry) => series.value(entry) ?? 0));
    return (
        <figure className="space-y-2">
            <div
                role="img"
                aria-label={`${series.label} por ${block}`}
                aria-describedby={descriptionId}
                className="flex h-20 items-end gap-0.5"
            >
                {entries.map((entry, index) => {
                    const value = series.value(entry);
                    const when = blockWhen(entry, block);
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
                            title={`${when}: ${series.format(value)}`}
                            className="flex-1 rounded-t-sm bg-primary"
                            style={{ height: `${max > 0 ? Math.max(2, (value / max) * 100) : 2}%` }}
                        />
                    );
                })}
            </div>
            <p id={descriptionId} className="text-sm text-muted-foreground">
                {summary}
            </p>
        </figure>
    );
}

/** O cartão de uma série: a média do período em destaque e, embaixo, o que mais couber (o gráfico, a faixa da FC). */
export function MetricCard({
    label,
    average,
    format,
    per,
    children,
}: {
    label: string;
    average: number | undefined;
    format: (value: number) => string;
    per: string;
    children: ReactNode;
}) {
    return (
        <li className="flex flex-col gap-1 rounded-lg bg-background p-4">
            <span className="text-sm text-muted-foreground">{label}</span>
            <span className="text-[22px] font-bold tabular-nums">
                {average !== undefined ? format(average) : '—'}
            </span>
            <span className="text-sm text-muted-foreground">
                {average !== undefined ? `média ${per}` : 'Sem dado no período.'}
            </span>
            {children}
        </li>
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

function HealthSummaryView({
    summary,
    now,
    metrics,
    showAlert,
    extraCards,
}: {
    summary: HealthSummary;
    now: Date;
    metrics: HealthMetric[];
    showAlert: (alert: HealthAlert) => boolean;
    extraCards?: ReactNode;
}) {
    const { one } = useProfessionalTerms();
    const block = healthBlock(summary);
    const alerts = (summary.alerts ?? [])
        .filter(showAlert)
        .map((alert) => alertText(alert, summary.lastSyncedAt, now, one))
        .filter((text): text is string => text !== null);
    return (
        <>
            <p className="text-sm text-muted-foreground">{syncText(summary.lastSyncedAt, now, one)}</p>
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
                        Os avisos comparam a última semana com as 4 semanas anteriores do próprio {one}. São
                        um ponto de conversa, não um diagnóstico.
                    </p>
                </section>
            ) : null}
            <ul
                aria-label="Métricas de saúde"
                className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-3"
            >
                {metrics.map((metric) => {
                    const extra = metric.extra?.(summary);
                    return (
                        <MetricCard
                            key={metric.key}
                            label={metric.label}
                            average={metric.average(summary)}
                            format={metric.format}
                            per={metric.per}
                        >
                            {extra ? <span className="text-sm text-muted-foreground">{extra}</span> : null}
                            {metric.key === 'activities' ? <ActivityTypes summary={summary} /> : null}
                            <HealthBars
                                series={metric}
                                entries={summary.totals ?? []}
                                block={block}
                                summary={chartSummary(metric, summary, block)}
                            />
                        </MetricCard>
                    );
                })}
                {extraCards}
            </ul>
        </>
    );
}

/** A leitura do resumo do health-service, como o TanStack Query a devolve. */
type SummaryRead = Pick<UseQueryResult<HealthSummary>, 'data' | 'error' | 'isError' | 'isPending'>;

/** O 403 do painel de saúde (sem o aceite ou além do limite do grátis), ou nada. */
function refusalOf(error: unknown): HealthAccessError | null {
    return error instanceof HealthAccessError ? error : null;
}

/**
 * O resumo do health-service no painel, com o que a pessoa pode ver (`metrics` e `showAlert`): carregando, o aviso de
 * que o cliente não compartilhou, a explicação do limite do grátis, o erro ou o resumo.
 */
export function HealthSummaryPart({
    read,
    now,
    metrics,
    showAlert,
    extraCards,
}: {
    read: SummaryRead;
    now: Date;
    metrics: HealthMetric[];
    showAlert: (alert: HealthAlert) => boolean;
    extraCards?: ReactNode;
}) {
    const { one } = useProfessionalTerms();
    const refusal = refusalOf(read.error);
    return (
        <>
            {read.isPending ? <p role="status">Carregando os dados de saúde…</p> : null}
            {refusal?.kind === 'NOT_SHARED' ? <Notice>{notSharedText(one)}</Notice> : null}
            {refusal?.kind === 'FREE_PLAN_LIMIT' ? <Notice>{refusal.message}</Notice> : null}
            {read.isError && !refusal ? <Alert>{messageOf(read.error)}</Alert> : null}
            {read.data ? (
                <HealthSummaryView
                    summary={read.data}
                    now={now}
                    metrics={metrics}
                    showAlert={showAlert}
                    extraCards={extraCards}
                />
            ) : null}
        </>
    );
}

const showEveryAlert = () => true;

/**
 * O painel de saúde do cliente para o personal (DEV-0326), na evolução: o resumo do health-service por semana, mês ou
 * 12 semanas, com os avisos por regra, as médias de passos, distância, sono, calorias ativas, atividades (por tipo),
 * frequência cardíaca (média, mínima e máxima) e FC de repouso (DEV-0343), e o último envio do app. A API decide o
 * acesso: sem o aceite do cliente, o painel diz que ele não compartilhou (sem botão para pedir); no grátis, mês e 12
 * semanas trazem a explicação da API. Nada de nutrição aqui (BR-03).
 */
export function HealthPanel({ clientId, now = new Date() }: { clientId: string; now?: Date }) {
    const api = useHealthApi();
    const { one } = useProfessionalTerms();
    const [period, setPeriod] = useState<HealthPeriod>('week');
    const summary = useQuery({
        queryKey: ['personal', 'client', clientId, 'health-summary', period],
        queryFn: () => api.clientSummary(clientId, period),
        retry: false,
    });

    return (
        <div className="space-y-4">
            <h5 className="text-sm font-medium">Saúde</h5>
            {refusalOf(summary.error)?.kind === 'NOT_SHARED' ? (
                <Notice>{notSharedText(one)}</Notice>
            ) : (
                <>
                    <PeriodChoice period={period} onChange={setPeriod} />
                    <HealthSummaryPart
                        read={summary}
                        now={now}
                        metrics={HEALTH_METRICS}
                        showAlert={showEveryAlert}
                    />
                </>
            )}
        </div>
    );
}
