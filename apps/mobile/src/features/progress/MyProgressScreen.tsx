import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { BodySeries, DietProgress, TrainingProgress } from '../../lib/api';
import { Alert, Button, Card, Choices, Illustration, LineChart, Screen, space, Text } from '../../ui';
import { BackButton } from '../../ui/Button';
import { messageOf } from '../profile/profileApi';
import { formatDate, formatKg } from '../workouts/workoutsApi';
import { ExercisePicker, rankExercises } from './ExercisePicker';
import {
    bodySummaries,
    formatNumber,
    PERIODS,
    periodStart,
    type PeriodWeeks,
    type ProgressApi,
} from './progressApi';

/** O estado de um bloco: carregando, com o dado ou com o erro. */
export type Block<T> = { data?: T; error?: string };

/**
 * Carrega o bloco de novo a cada mudança de `key`; o erro fica no bloco, sem derrubar os outros. A resposta de uma chave
 * antiga (o período trocado antes de ela chegar) é descartada. Também serve o painel de saúde (DEV-0324).
 */
export function useBlock<T>(load: () => Promise<T>, key: string): Block<T> {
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

/** As seções da Evolução (DEV-0250), uma por aba: o treino, a dieta e o corpo. */
export type ProgressSection = 'training' | 'diet' | 'body';

/** Nenhuma chamada: a seção que não está na tela não pede dado à API. */
export const idle = () => new Promise<never>(() => undefined);

/**
 * Minha evolução (DEV-0096, FR-58), uma seção por vez desde a DEV-0250: treino (aderência do período e carga do
 * exercício escolhido, com o atalho para os recordes), dieta (aderência do período) ou corpo (primeiro valor, último e
 * variação de cada medida, com o % de gordura por método, e os atalhos para a avaliação online e a comparação de
 * fotos). O período do treino e o da dieta vêm de fora, para cada aba lembrar o seu; o corpo mostra o histórico
 * inteiro, que a API devolve sem período. Sem ficha, sem plano ou sem avaliação, o bloco diz o que falta; erro de
 * conexão deixa tentar de novo.
 */
export function MyProgressScreen({
    api,
    section,
    now = new Date(),
    weeks = 4,
    onWeeks = () => undefined,
    onRecords = () => undefined,
    onAssessment = () => undefined,
    onCompare = () => undefined,
    onDone = () => undefined,
}: {
    api: ProgressApi;
    section: ProgressSection;
    now?: Date;
    weeks?: PeriodWeeks;
    onWeeks?: (weeks: PeriodWeeks) => void;
    onRecords?: () => void;
    onAssessment?: () => void;
    onCompare?: () => void;
    onDone?: () => void;
}) {
    const [attempt, setAttempt] = useState(0);
    const [exerciseId, setExerciseId] = useState<string>();
    const from = periodStart(now, weeks);

    const training = useBlock<TrainingProgress>(
        section === 'training' ? () => api.training(from) : idle,
        `${section}:${from}:${attempt}`,
    );
    const diet = useBlock<DietProgress>(
        section === 'diet' ? () => api.diet(from) : idle,
        `${section}:${from}:${attempt}`,
    );
    const body = useBlock<BodySeries>(section === 'body' ? () => api.body() : idle, `${section}:${attempt}`);
    const failed = Boolean(training.error ?? diet.error ?? body.error);

    // Só os exercícios com treino no período, os mais treinados primeiro (DEV-0254).
    const exercises = rankExercises(
        (training.data?.exercises ?? []).filter((item) => (item.points ?? []).length > 0),
    );
    const exercise = exercises.find((item) => item.exerciseId === exerciseId) ?? exercises[0];
    const trainingAdherence = training.data?.adherence;
    const dietAdherence = diet.data?.adherence;
    const summaries = body.data ? bodySummaries(body.data) : undefined;

    return (
        <Screen title="Minha evolução">
            {section === 'body' ? null : (
                <Choices
                    label="Período"
                    options={PERIODS.map((option) => ({ value: String(option), label: `${option} semanas` }))}
                    selected={[String(weeks)]}
                    onToggle={(value) => onWeeks(Number(value) as PeriodWeeks)}
                />
            )}
            {failed ? (
                <Button onPress={() => setAttempt((current) => current + 1)}>Tentar de novo</Button>
            ) : null}

            {section === 'training' ? (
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
                            <ExercisePicker
                                exercises={exercises}
                                selected={exercise}
                                onSelect={setExerciseId}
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
            ) : null}

            {section === 'diet' ? (
                <Card accessibilityLabel="Dieta">
                    <Text variant="subtitle">Dieta</Text>
                    {diet.error ? <Alert>{diet.error}</Alert> : null}
                    {!diet.data && !diet.error ? (
                        <Text accessibilityLiveRegion="polite" color="textSecondary">
                            Carregando a dieta…
                        </Text>
                    ) : null}
                    {dietAdherence && dietAdherence.percent === undefined ? (
                        <Text>
                            Sem plano alimentar no período. A aderência aparece com o plano publicado.
                        </Text>
                    ) : null}
                    {dietAdherence && dietAdherence.percent !== undefined ? (
                        <Text>
                            Aderência: {formatNumber(dietAdherence.done ?? 0)} de {dietAdherence.prescribed}{' '}
                            refeições ({formatNumber(dietAdherence.percent)}%)
                        </Text>
                    ) : null}
                </Card>
            ) : null}

            {section === 'body' ? (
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
                    <Button onPress={onAssessment}>Avaliação online</Button>
                    <Button onPress={onCompare}>Comparar fotos</Button>
                </Card>
            ) : null}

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
