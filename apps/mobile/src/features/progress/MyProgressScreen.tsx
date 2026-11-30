import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { BodySeries, DietProgress, TrainingProgress } from '../../lib/api';
import { Alert, Button, Card, Choices, Illustration, LineChart, Screen, space, Text } from '../../ui';
import { BackButton } from '../../ui/Button';
import { messageOf } from '../profile/profileApi';
import { formatDate, formatKg } from '../workouts/workoutsApi';
import {
    bodySummaries,
    formatNumber,
    PERIODS,
    periodStart,
    type PeriodWeeks,
    type ProgressApi,
} from './progressApi';

/** O estado de um bloco: carregando, com o dado ou com o erro. */
type Block<T> = { data?: T; error?: string };

/** Carrega o bloco de novo a cada mudança de `key`; o erro fica no bloco, sem derrubar os outros. */
function useBlock<T>(load: () => Promise<T>, key: string): Block<T> {
    // O resultado guarda a chave de que veio: com a chave nova, o bloco volta a carregar sem limpar o estado no efeito.
    const [block, setBlock] = useState<Block<T> & { key?: string }>({});
    useEffect(() => {
        let active = true;
        load().then(
            (data) => active && setBlock({ key, data }),
            (error) => active && setBlock({ key, error: messageOf(error) }),
        );
        return () => {
            active = false;
        };
        // `load` muda a cada render; quem decide recarregar é a chave.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    return block.key === key ? block : {};
}

/**
 * Minha evolução (DEV-0096, FR-58): treino (aderência do período e carga do exercício escolhido, com o atalho para os
 * recordes), dieta (aderência do período) e corpo (primeiro valor, último e variação de cada medida, com o % de
 * gordura por método). Sem ficha, sem plano ou sem avaliação, o bloco diz o que falta; erro de conexão deixa tentar
 * de novo.
 */
export function MyProgressScreen({
    api,
    now = new Date(),
    onRecords,
    onDone,
}: {
    api: ProgressApi;
    now?: Date;
    onRecords: () => void;
    onDone: () => void;
}) {
    const [weeks, setWeeks] = useState<PeriodWeeks>(4);
    const [attempt, setAttempt] = useState(0);
    const [exerciseId, setExerciseId] = useState<string>();
    const from = periodStart(now, weeks);

    const training = useBlock<TrainingProgress>(() => api.training(from), `${from}:${attempt}`);
    const diet = useBlock<DietProgress>(() => api.diet(from), `${from}:${attempt}`);
    const body = useBlock<BodySeries>(() => api.body(), String(attempt));
    const failed = Boolean(training.error ?? diet.error ?? body.error);

    const exercises = (training.data?.exercises ?? []).filter((item) => (item.points ?? []).length > 0);
    const exercise = exercises.find((item) => item.exerciseId === exerciseId) ?? exercises[0];
    const trainingAdherence = training.data?.adherence;
    const dietAdherence = diet.data?.adherence;
    const summaries = body.data ? bodySummaries(body.data) : undefined;

    return (
        <Screen title="Minha evolução">
            <Choices
                label="Período"
                options={PERIODS.map((option) => ({ value: String(option), label: `${option} semanas` }))}
                selected={[String(weeks)]}
                onToggle={(value) => setWeeks(Number(value) as PeriodWeeks)}
            />
            {failed ? (
                <Button onPress={() => setAttempt((current) => current + 1)}>Tentar de novo</Button>
            ) : null}

            <Card accessibilityLabel="Treino">
                <Text variant="subtitle">Treino</Text>
                {training.error ? <Alert>{training.error}</Alert> : null}
                {!training.data && !training.error ? (
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Carregando o treino…
                    </Text>
                ) : null}
                {trainingAdherence && trainingAdherence.percent === undefined ? (
                    <Text>Sem ficha no período. A aderência aparece com a ficha publicada.</Text>
                ) : null}
                {/* Esperado fracionado abaixo de 1 treino (ficha de poucos dias) não diz nada a quem treina; a regra
                    do cálculo continua a da DEV-0091 (DEV-0191, igual à web na DEV-0188). */}
                {trainingAdherence && trainingAdherence.percent !== undefined ? (
                    (trainingAdherence.expected ?? 0) < 1 ? (
                        <Text>
                            Ficha publicada há pouco: a aderência aparece a partir da primeira semana.
                        </Text>
                    ) : (
                        <Text>
                            Aderência: {trainingAdherence.done} de{' '}
                            {formatNumber(trainingAdherence.expected ?? 0)} treinos esperados (
                            {formatNumber(trainingAdherence.percent)}%)
                        </Text>
                    )
                ) : null}
                {training.data && exercises.length === 0 ? (
                    <Text>Nenhum treino finalizado no período.</Text>
                ) : null}
                {exercise ? (
                    <>
                        <Choices
                            label="Exercício"
                            options={exercises.map((item) => ({
                                value: item.exerciseId ?? '',
                                label: item.name ?? '',
                            }))}
                            selected={[exercise.exerciseId ?? '']}
                            onToggle={setExerciseId}
                        />
                        <Trend
                            title="Carga máxima"
                            unit="kg"
                            values={(exercise.points ?? []).flatMap((point) =>
                                point.maxLoadKg === undefined ? [] : [point.maxLoadKg],
                            )}
                        />
                        {(exercise.points ?? []).map((point) => (
                            <Text key={point.date}>
                                {formatDate(point.date)}:{' '}
                                {point.maxLoadKg === undefined ? 'sem carga' : formatKg(point.maxLoadKg)},
                                volume {formatKg(point.volumeKg ?? 0)}
                            </Text>
                        ))}
                    </>
                ) : null}
                <Button onPress={onRecords}>Ver recordes</Button>
            </Card>

            <Card accessibilityLabel="Dieta">
                <Text variant="subtitle">Dieta</Text>
                {diet.error ? <Alert>{diet.error}</Alert> : null}
                {!diet.data && !diet.error ? (
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Carregando a dieta…
                    </Text>
                ) : null}
                {dietAdherence && dietAdherence.percent === undefined ? (
                    <Text>Sem plano alimentar no período. A aderência aparece com o plano publicado.</Text>
                ) : null}
                {dietAdherence && dietAdherence.percent !== undefined ? (
                    <Text>
                        Aderência: {formatNumber(dietAdherence.done ?? 0)} de {dietAdherence.prescribed}{' '}
                        refeições ({formatNumber(dietAdherence.percent)}%)
                    </Text>
                ) : null}
            </Card>

            <Card accessibilityLabel="Corpo">
                <Text variant="subtitle">Corpo</Text>
                {body.error ? <Alert>{body.error}</Alert> : null}
                {!body.data && !body.error ? (
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Carregando o corpo…
                    </Text>
                ) : null}
                {summaries?.length === 0 ? (
                    <View style={styles.empty}>
                        <View {...decorative}>
                            <Illustration name="assessment" />
                        </View>
                        <Text>Nenhuma avaliação ainda. Faça a avaliação online para acompanhar.</Text>
                    </View>
                ) : null}
                <Trend
                    title="Peso"
                    unit="kg"
                    values={(body.data?.weightKg ?? []).flatMap((point) =>
                        point.value === undefined ? [] : [point.value],
                    )}
                />
                {summaries?.map((summary) => (
                    <Text key={summary.label}>
                        {summary.label}: {summary.text}
                    </Text>
                ))}
            </Card>

            <BackButton onPress={onDone} />
        </Screen>
    );
}

/** Desenho que o leitor de tela pula; o texto ao lado já diz o mesmo. */
const decorative = {
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
} as const;

/**
 * Tendência de uma medida (DEV-0200): o valor atual e a variação desde o primeiro, escritos, e o gráfico de linha com
 * área. Com menos de dois valores não há tendência, e o bloco fica de fora.
 */
function Trend({ title, unit, values }: { title: string; unit: string; values: number[] }) {
    if (values.length < 2) return null;
    const first = values[0] ?? 0;
    const last = values[values.length - 1] ?? 0;
    const delta = Math.round((last - first) * 10) / 10;
    const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
    const change = `${sign}${formatNumber(Math.abs(delta))} ${unit}`;
    return (
        <View style={styles.trend}>
            <Text variant="secondary" color="textSecondary">
                {title}
            </Text>
            <Text variant="title" tabular>
                {formatNumber(last)} {unit}{' '}
                <Text variant="secondary" color="textSecondary">
                    ({change} no período)
                </Text>
            </Text>
            <LineChart
                values={values}
                accessibilityLabel={`${title}: de ${formatNumber(first)} para ${formatNumber(last)} ${unit}`}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    trend: { gap: space[1] },
    empty: { alignItems: 'center', gap: space[2] },
});
