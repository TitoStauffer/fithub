import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Input, Select } from '@/components/ui/field';
import { Tabs } from '@/components/ui/tabs';
import { messageOf } from '@/features/clients/messages';
import { useClientApi } from '@/features/clients/useClientApi';
import { useTrainingApi } from '@/features/exercises/useTrainingApi';
import { HealthPanel } from '@/features/health/HealthPanel';

import { BodyEvolution } from './BodyEvolution';
import { LineChart } from './LineChart';
import { PeriodSelect } from './PeriodSelect';
import { formatDay, periodStart, type PeriodWeeks } from './progressPeriod';
import {
    bodyFatCard,
    bodySeriesKey,
    matchesExercise,
    monthStart,
    weightCard,
    type SummaryCard,
} from './progressSummary';

const PERCENT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

const TABS = [
    { id: 'corpo', label: 'Corpo' },
    { id: 'treino', label: 'Treino' },
    { id: 'recordes', label: 'Recordes' },
    // O resumo de saúde só é pedido com a aba aberta: cada leitura do profissional entra na auditoria (DEV-0326).
    { id: 'saude', label: 'Saúde' },
];

/** O recorde lançado à mão pelo aluno vem marcado, como no app dele (FR-54, DEV-0158). */
function ManualMark({ source }: { source?: string }) {
    return source === 'MANUAL' ? <span className="ml-1 text-xs text-muted-foreground"> (manual)</span> : null;
}

/**
 * Um cartão do resumo; sem dado, o traço e o que falta. Enquanto a leitura não volta, ou quando ela falha, o cartão não
 * afirma ausência: diz que está carregando ou que não carregou (a aba aberta mostra o motivo do erro).
 */
function Summary({
    label,
    card,
    empty,
    read,
}: {
    label: string;
    card: SummaryCard | undefined;
    empty: string;
    read: { isPending: boolean; isError: boolean };
}) {
    const detail = read.isPending
        ? 'Carregando…'
        : read.isError
          ? 'Não foi possível carregar.'
          : (card?.detail ?? empty);
    return (
        <li className="flex flex-col gap-1 rounded-lg bg-background p-4">
            <span className="text-sm text-muted-foreground">{label}</span>
            <span className="text-[22px] font-bold">{card?.value ?? '—'}</span>
            <span className="text-sm text-muted-foreground">{detail}</span>
        </li>
    );
}

/**
 * Evolução do aluno vinculado para o personal, em painel (DEV-0094, FR-56; DEV-0265): cartões de resumo no topo (peso,
 * % de gordura, treinos no mês e aderência) e as abas Corpo, Treino e Recordes. Cada bloco diz o que falta quando não
 * há dado. O % de gordura vem por método e nunca mistura métodos (BR-12). A aba Saúde traz o painel do health-service
 * (DEV-0326), com o período próprio dele.
 */
export function ClientProgressSection({ clientId, now = new Date() }: { clientId: string; now?: Date }) {
    const training = useTrainingApi();
    const clients = useClientApi();
    const [weeks, setWeeks] = useState<PeriodWeeks>(4);
    const [tab, setTab] = useState('corpo');
    const [exerciseId, setExerciseId] = useState('');
    const [search, setSearch] = useState('');
    const from = periodStart(now, weeks);
    const month = monthStart(now);

    const progress = useQuery({
        queryKey: ['personal', 'client', clientId, 'progress', from],
        queryFn: () => training.clientProgress(clientId, from),
        retry: false,
    });
    const monthProgress = useQuery({
        queryKey: ['personal', 'client', clientId, 'progress', month],
        queryFn: () => training.clientProgress(clientId, month),
        retry: false,
    });
    const records = useQuery({
        queryKey: ['personal', 'client', clientId, 'records'],
        queryFn: () => training.clientRecords(clientId),
        retry: false,
    });
    const body = useQuery({
        queryKey: bodySeriesKey(clientId),
        queryFn: () => clients.clientBodySeries(clientId),
        retry: false,
    });

    const adherence = progress.data?.adherence;
    const monthAdherence = monthProgress.data?.adherence;
    const exercises = (progress.data?.exercises ?? []).filter(
        (exercise) => (exercise.points ?? []).length > 0,
    );
    const exercise = exercises.find((item) => item.exerciseId === exerciseId) ?? exercises[0];
    const found = (records.data ?? []).filter((record) => matchesExercise(record.exerciseName, search));

    return (
        <section aria-label="Evolução" className="space-y-4 rounded-lg border border-border bg-card p-6">
            <div className="flex items-center gap-3">
                <h4 className="font-medium">Evolução</h4>
                {/* A aba Saúde tem o período próprio; o de 4/8/12 semanas sai para não confundir (DEV-0343). */}
                {tab !== 'saude' ? <PeriodSelect weeks={weeks} onChange={setWeeks} /> : null}
            </div>

            <ul aria-label="Resumo" className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3">
                <Summary
                    label="Peso"
                    card={body.data ? weightCard(body.data.weightKg ?? [], from, weeks) : undefined}
                    empty="Nenhuma avaliação com peso."
                    read={body}
                />
                <Summary
                    label="% de gordura"
                    card={body.data ? bodyFatCard(body.data.bodyFat, from) : undefined}
                    empty="Nenhuma avaliação com % de gordura."
                    read={body}
                />
                <Summary
                    label="Treinos no mês"
                    card={
                        monthAdherence &&
                        monthAdherence.percent !== undefined &&
                        (monthAdherence.expected ?? 0) >= 1
                            ? {
                                  value: String(monthAdherence.done ?? 0),
                                  detail: `de ${PERCENT.format(monthAdherence.expected ?? 0)} esperados`,
                              }
                            : undefined
                    }
                    // Esperado abaixo de 1 treino (começo do mês ou ficha nova) não diz nada, como na DEV-0188.
                    empty={
                        monthAdherence?.percent === undefined
                            ? 'Nenhuma ficha publicada no mês.'
                            : 'Ficha publicada há pouco: o esperado aparece a partir da primeira semana.'
                    }
                    read={monthProgress}
                />
                <Summary
                    label="Aderência à ficha"
                    card={
                        adherence && adherence.percent !== undefined && (adherence.expected ?? 0) >= 1
                            ? {
                                  value: `${PERCENT.format(adherence.percent)}%`,
                                  detail: `nas últimas ${weeks} semanas`,
                              }
                            : undefined
                    }
                    empty="Sem treino esperado no período."
                    read={progress}
                />
            </ul>

            <Tabs label="Evolução do aluno" idPrefix="evolucao" items={TABS} selected={tab} onSelect={setTab}>
                {tab === 'corpo' ? <BodyEvolution clientId={clientId} /> : null}

                {tab === 'treino' ? (
                    <div className="space-y-4">
                        <div className="space-y-1">
                            <h5 className="text-sm font-medium">Aderência</h5>
                            {progress.isPending ? <p role="status">Carregando a aderência…</p> : null}
                            {progress.isError ? <p role="alert">{messageOf(progress.error)}</p> : null}
                            {adherence && adherence.percent === undefined ? (
                                <p className="text-muted-foreground">Nenhuma ficha publicada no período.</p>
                            ) : null}
                            {adherence && adherence.percent !== undefined ? (
                                <>
                                    {/* Esperado fracionado abaixo de 1 treino (ficha de poucos dias) não diz nada ao
                                        profissional; a regra do cálculo continua a da DEV-0091 (DEV-0188). */}
                                    {(adherence.expected ?? 0) < 1 ? (
                                        <p>
                                            Ficha publicada há pouco: a aderência aparece a partir da primeira
                                            semana.
                                        </p>
                                    ) : (
                                        <p>
                                            {adherence.done} de {PERCENT.format(adherence.expected ?? 0)}{' '}
                                            treinos esperados ({PERCENT.format(adherence.percent)}%)
                                        </p>
                                    )}
                                    <LineChart
                                        title="Treinos finalizados por semana"
                                        unit="treinos"
                                        points={(adherence.weeks ?? []).map((week) => ({
                                            label: `${formatDay(week.start)} a ${formatDay(week.end)}`,
                                            value: week.done ?? 0,
                                        }))}
                                    />
                                </>
                            ) : null}
                        </div>

                        <div className="space-y-1">
                            <h5 className="text-sm font-medium">Carga e volume</h5>
                            {progress.data && exercises.length === 0 ? (
                                <p className="text-muted-foreground">Nenhum treino finalizado no período.</p>
                            ) : null}
                            {exercise ? (
                                <>
                                    <label className="flex items-center gap-2 text-sm">
                                        Exercício
                                        <Select
                                            className="w-auto"
                                            value={exercise.exerciseId}
                                            onChange={(event) => setExerciseId(event.target.value)}
                                        >
                                            {exercises.map((item) => (
                                                <option key={item.exerciseId} value={item.exerciseId}>
                                                    {item.name}
                                                </option>
                                            ))}
                                        </Select>
                                    </label>
                                    <LineChart
                                        title={`Maior carga: ${exercise.name ?? ''}`}
                                        unit="kg"
                                        points={(exercise.points ?? [])
                                            .filter((point) => point.maxLoadKg !== undefined)
                                            .map((point) => ({
                                                label: formatDay(point.date),
                                                value: point.maxLoadKg ?? 0,
                                            }))}
                                    />
                                    <LineChart
                                        title={`Volume: ${exercise.name ?? ''}`}
                                        unit="kg"
                                        points={(exercise.points ?? []).map((point) => ({
                                            label: formatDay(point.date),
                                            value: point.volumeKg ?? 0,
                                        }))}
                                    />
                                </>
                            ) : null}
                        </div>
                    </div>
                ) : null}

                {tab === 'recordes' ? (
                    <div className="space-y-2">
                        {records.isPending ? <p role="status">Carregando os recordes…</p> : null}
                        {records.isError ? <p role="alert">{messageOf(records.error)}</p> : null}
                        {records.data && records.data.length === 0 ? (
                            <p className="text-muted-foreground">Nenhum recorde ainda.</p>
                        ) : null}
                        {records.data && records.data.length > 0 ? (
                            <>
                                <Input
                                    type="search"
                                    aria-label="Buscar exercício nos recordes"
                                    placeholder="Buscar exercício"
                                    className="max-w-xs"
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                />
                                {found.length === 0 ? (
                                    <p className="text-muted-foreground">Nenhum exercício encontrado.</p>
                                ) : (
                                    <table className="text-sm">
                                        <caption className="text-left font-medium">
                                            Recordes por exercício
                                        </caption>
                                        <thead>
                                            <tr>
                                                <th scope="col" className="pr-4 text-left">
                                                    Exercício
                                                </th>
                                                <th scope="col" className="pr-4 text-left">
                                                    Maior carga
                                                </th>
                                                <th scope="col" className="text-left">
                                                    1RM estimado
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {found.map((record) => (
                                                <tr key={record.exerciseId}>
                                                    <td className="pr-4">{record.exerciseName}</td>
                                                    <td className="pr-4">
                                                        {record.maxLoad
                                                            ? `${PERCENT.format(record.maxLoad.valueKg ?? 0)} kg × ${record.maxLoad.reps ?? 0} em ${formatDay(record.maxLoad.date)}`
                                                            : '—'}
                                                        <ManualMark source={record.maxLoad?.source} />
                                                    </td>
                                                    <td>
                                                        {record.estimatedOneRepMax
                                                            ? `${PERCENT.format(record.estimatedOneRepMax.valueKg ?? 0)} kg`
                                                            : '—'}
                                                        <ManualMark
                                                            source={record.estimatedOneRepMax?.source}
                                                        />
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </>
                        ) : null}
                    </div>
                ) : null}

                {tab === 'saude' ? <HealthPanel clientId={clientId} now={now} /> : null}
            </Tabs>
        </section>
    );
}
