import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { messageOf } from '@/features/clients/messages';
import { useNutritionApi } from '@/features/foods/useNutritionApi';
import type { SummaryCard } from '@/features/progress/progressSummary';
import { SummaryItem, type SummaryRead } from '@/features/progress/SummaryItem';
import { HealthAccessError, type HealthPeriod } from '@/lib/healthApi';
import type { DailyNutrition } from '@/lib/nutritionApi';

import {
    healthBlock,
    NUTRITION_SERIES,
    NUTRITIONIST_METRICS,
    nutritionistAlert,
    seriesAverage,
    seriesSummary,
} from './healthFormat';
import { HealthBars, HealthSummaryPart, MetricCard, Notice, PeriodChoice } from './HealthPanel';
import { useHealthApi } from './useHealthApi';

/** A adesão à dieta e a proteína estimada por dia (ou por semana), em cartões com o gráfico de cada uma. */
function DailyNutritionView({ daily }: { daily: DailyNutrition }) {
    const block = healthBlock(daily);
    const entries = daily.days ?? [];
    return (
        <ul aria-label="Dieta" className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-3">
            {NUTRITION_SERIES.map((series) => {
                const average = seriesAverage(series, entries);
                return (
                    <MetricCard
                        key={series.key}
                        label={series.label}
                        average={average}
                        format={series.format}
                        per={series.per}
                    >
                        <HealthBars
                            series={series}
                            entries={entries}
                            block={block}
                            summary={seriesSummary(series, entries, average, block)}
                        />
                    </MetricCard>
                );
            })}
        </ul>
    );
}

/**
 * O painel de saúde do paciente para a nutricionista (DEV-0327), na evolução. No mesmo seletor de semana, mês ou 12
 * semanas, duas leituras independentes, e o erro de uma não derruba a outra:
 * - o resumo do health-service, só com o que ela pode ver (passos, calorias ativas e sono, sem os avisos de frequência
 *   cardíaca; ADR-019, item 6), mais o peso da última avaliação, que a evolução já leu;
 * - a adesão à dieta e a proteína estimada do nutrition-service (DEV-0325), que não dependem do aceite dos dados de
 *   saúde: sem o aceite, só elas aparecem, com o aviso de que o cliente não compartilhou.
 * No grátis, mês e 12 semanas trazem a explicação da API em cada parte.
 */
export function NutritionistHealthPanel({
    clientId,
    weight,
    now = new Date(),
}: {
    clientId: string;
    /** O peso da última avaliação, da série corporal que a evolução já leu. */
    weight: SummaryRead & { card: SummaryCard | undefined };
    now?: Date;
}) {
    const health = useHealthApi();
    const nutrition = useNutritionApi();
    const [period, setPeriod] = useState<HealthPeriod>('week');
    const summary = useQuery({
        queryKey: ['nutritionist', 'client', clientId, 'health-summary', period],
        queryFn: () => health.clientSummary(clientId, period),
        retry: false,
    });
    const daily = useQuery({
        queryKey: ['nutritionist', 'client', clientId, 'daily-nutrition', period],
        queryFn: () => nutrition.clientDailyNutrition(clientId, period),
        retry: false,
    });
    const dailyRefusal = daily.error instanceof HealthAccessError ? daily.error : null;

    return (
        <div className="space-y-4">
            <h5 className="text-sm font-medium">Saúde</h5>
            <PeriodChoice period={period} onChange={setPeriod} />
            <HealthSummaryPart
                read={summary}
                now={now}
                metrics={NUTRITIONIST_METRICS}
                showAlert={nutritionistAlert}
                extraCards={
                    <SummaryItem
                        label="Peso"
                        card={weight.card}
                        empty="Nenhuma avaliação com peso."
                        read={weight}
                    />
                }
            />
            <section aria-label="Adesão e proteína" className="space-y-2">
                <h6 className="text-sm font-medium">Adesão à dieta e proteína</h6>
                {daily.isPending ? <p role="status">Carregando a adesão e a proteína…</p> : null}
                {dailyRefusal ? <Notice>{dailyRefusal.message}</Notice> : null}
                {daily.isError && !dailyRefusal ? <Alert>{messageOf(daily.error)}</Alert> : null}
                {daily.data ? <DailyNutritionView daily={daily.data} /> : null}
            </section>
        </div>
    );
}
