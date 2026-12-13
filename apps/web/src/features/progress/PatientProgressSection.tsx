import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Tabs } from '@/components/ui/tabs';
import { messageOf } from '@/features/clients/messages';
import { useClientApi } from '@/features/clients/useClientApi';
import { useNutritionApi } from '@/features/foods/useNutritionApi';
import { NutritionistHealthPanel } from '@/features/health/NutritionistHealthPanel';

import { BodyEvolution } from './BodyEvolution';
import { DietCalendar } from './DietCalendar';
import { LineChart } from './LineChart';
import { PeriodSelect } from './PeriodSelect';
import { formatDay, periodStart, type PeriodWeeks } from './progressPeriod';
import { bodySeriesKey, lastWeightCard } from './progressSummary';

/** No lugar da foto do prato apagada por inatividade no grátis (DEV-0311). */
const PHOTO_ERASED_NOTICE =
    'As fotos desta refeição foram apagadas depois de 6 meses sem entrar no plano grátis.';

const NUMBER = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

const TABS = [
    { id: 'dieta', label: 'Dieta' },
    // O painel de saúde só é pedido com a aba aberta: cada leitura da nutricionista entra na auditoria (DEV-0327).
    { id: 'saude', label: 'Saúde' },
];

/**
 * Evolução do paciente vinculado para a nutricionista (DEV-0095, FR-57): aderência do período com a série diária, as
 * alternativas mais usadas, os desvios com o texto e a foto (pela URL temporária) e a evolução corporal. Cada bloco
 * diz o que falta quando não há dado. O calendário do mês (DEV-0263) mostra a adesão dia a dia. A aba Saúde traz o
 * painel de saúde da nutricionista (DEV-0327), com o período próprio dele e o peso da série corporal já lida aqui.
 */
export function PatientProgressSection({ clientId, now = new Date() }: { clientId: string; now?: Date }) {
    const nutrition = useNutritionApi();
    const clients = useClientApi();
    const [weeks, setWeeks] = useState<PeriodWeeks>(4);
    const [tab, setTab] = useState('dieta');
    const from = periodStart(now, weeks);

    const progress = useQuery({
        queryKey: ['nutritionist', 'client', clientId, 'diet-progress', from],
        queryFn: () => nutrition.clientDietProgress(clientId, from),
        retry: false,
    });
    const adherence = progress.data?.adherence;
    const alternatives = progress.data?.alternatives ?? [];
    const deviations = progress.data?.deviations ?? [];
    // A mesma série da evolução corporal (mesma chave, uma leitura só); o peso dela vai para a aba Saúde.
    const body = useQuery({
        queryKey: bodySeriesKey(clientId),
        queryFn: () => clients.clientBodySeries(clientId),
        retry: false,
    });

    return (
        <section
            aria-label="Evolução da dieta"
            className="space-y-4 rounded-lg border border-border bg-card p-6"
        >
            <div className="flex items-center gap-3">
                <h4 className="font-medium">Evolução</h4>
                {/* A aba Saúde tem o período próprio; o de 4/8/12 semanas sai para não confundir. */}
                {tab !== 'saude' ? <PeriodSelect weeks={weeks} onChange={setWeeks} /> : null}
            </div>

            <Tabs
                label="Evolução do paciente"
                idPrefix="evolucao-dieta"
                items={TABS}
                selected={tab}
                onSelect={setTab}
            >
                {tab === 'dieta' ? (
                    <div className="space-y-4">
                        <div className="space-y-1">
                            <h5 className="text-sm font-medium">Aderência</h5>
                            {progress.isPending ? <p role="status">Carregando a aderência…</p> : null}
                            {progress.isError ? <p role="alert">{messageOf(progress.error)}</p> : null}
                            {adherence && adherence.percent === undefined ? (
                                <p className="text-muted-foreground">Nenhum plano publicado no período.</p>
                            ) : null}
                            {adherence && adherence.percent !== undefined ? (
                                <>
                                    <p>
                                        {NUMBER.format(adherence.done ?? 0)} de {adherence.prescribed}{' '}
                                        refeições prescritas ({NUMBER.format(adherence.percent)}%)
                                    </p>
                                    <LineChart
                                        title="Refeições feitas por dia"
                                        unit="refeições"
                                        points={(adherence.days ?? []).map((day) => ({
                                            label: formatDay(day.day),
                                            value: day.done ?? 0,
                                        }))}
                                    />
                                </>
                            ) : null}
                        </div>

                        {progress.data ? (
                            <div className="space-y-1">
                                <h5 className="text-sm font-medium">Alternativas mais usadas</h5>
                                {alternatives.length === 0 ? (
                                    <p className="text-muted-foreground">
                                        Nenhuma alternativa usada no período.
                                    </p>
                                ) : (
                                    <ol className="list-decimal pl-5 text-sm">
                                        {alternatives.map((alternative) => (
                                            <li key={alternative.foodId}>
                                                {alternative.foodName}: {alternative.times}{' '}
                                                {alternative.times === 1 ? 'vez' : 'vezes'}
                                            </li>
                                        ))}
                                    </ol>
                                )}
                            </div>
                        ) : null}

                        {progress.data ? (
                            <div className="space-y-1">
                                <h5 className="text-sm font-medium">Desvios</h5>
                                {deviations.length === 0 ? (
                                    <p className="text-muted-foreground">
                                        Nenhum desvio registrado no período.
                                    </p>
                                ) : (
                                    <ul aria-label="Desvios" className="space-y-2">
                                        {deviations.map((deviation) => (
                                            <li
                                                key={deviation.logId}
                                                className="rounded-lg border border-border bg-card p-4 text-sm"
                                            >
                                                <p className="font-medium">
                                                    {formatDay(deviation.day)} · {deviation.mealName}
                                                </p>
                                                {deviation.deviation ? <p>{deviation.deviation}</p> : null}
                                                {deviation.photoUrl ? (
                                                    <a
                                                        className="font-semibold underline"
                                                        href={deviation.photoUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                    >
                                                        Ver foto do prato
                                                    </a>
                                                ) : null}
                                                {deviation.photoErasedForInactivityAt ? (
                                                    <p role="note" className="text-muted-foreground">
                                                        {PHOTO_ERASED_NOTICE}
                                                    </p>
                                                ) : null}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        ) : null}

                        <DietCalendar clientId={clientId} now={now} />

                        <BodyEvolution clientId={clientId} />
                    </div>
                ) : null}

                {tab === 'saude' ? (
                    <NutritionistHealthPanel
                        clientId={clientId}
                        now={now}
                        weight={{
                            card: body.data ? lastWeightCard(body.data.weightKg ?? []) : undefined,
                            isPending: body.isPending,
                            isError: body.isError,
                        }}
                    />
                ) : null}
            </Tabs>
        </section>
    );
}
