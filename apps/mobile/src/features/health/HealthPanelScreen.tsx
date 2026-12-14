import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { HealthPeriod, HealthSummary } from '../../lib/api';
import {
    Alert,
    Badge,
    Button,
    Card,
    Choices,
    type ColorRoles,
    EmptyState,
    radius,
    Screen,
    space,
    Text,
    useColors,
    useStyles,
} from '../../ui';
import { PROFESSIONAL_LABELS } from '../links/linksApi';
import { PlusNotice } from '../plan/PlusNotice';
import { useIsFree } from '../plan/PlanProvider';
import { idle, useBlock, type Block } from '../progress/MyProgressScreen';
import type { ProgressApi } from '../progress/progressApi';
import { consentRows, type HealthConsentsApi } from './healthConsentsApi';
import { kilometers } from './healthDay';
import {
    activityRows,
    durationText,
    hasHealthData,
    HEALTH_PERIODS,
    heartRows,
    periodFrom,
    periodName,
    phoneOnly,
    plusOnly,
    proteinText,
    sessionsText,
    sleepSeries,
    stepsSeries,
    trainingText,
    dietText,
    weightText,
    type BarSeries,
    type HealthPanelApi,
} from './healthPanel';

/**
 * O painel "Saúde" da Evolução (DEV-0324, PRD FR-69 e FR-70), do esboço aprovado pelo Tito em 08/12/2026: Semana, Mês e
 * 12 semanas; os gráficos de passos e de sono com a média; as atividades do período por tipo, em português; a frequência
 * cardíaca (repouso, média, mínima e máxima, decisão de 13/12/2026); o bloco "Cruzando com o FitHub" (treinos feitos,
 * dieta seguida, proteína estimada e peso); e o bloco "Quem vê", que leva aos aceites (DEV-0337).
 *
 * O app compõe o painel chamando cada serviço pelo próprio endpoint (ADR-019, item 7): o health (resumo), o nutrition
 * (proteína e adesão por dia, DEV-0325), o training (treinos do período) e o client (peso). Cada leitura é um bloco: a
 * falha de uma não derruba as outras. No grátis, o mês e as 12 semanas mostram "Disponível no Plus", sem preço nem link
 * (DEV-0237), e nada é lido; com o plano ainda desconhecido, a API decide e explica a recusa.
 */
export function HealthPanelScreen({
    api,
    progress,
    consents,
    period,
    onPeriod,
    now = new Date(),
    onOpenConsents,
    onConnect,
}: {
    api: HealthPanelApi;
    /** Os treinos do training e o peso do client, os mesmos da Evolução. */
    progress: ProgressApi;
    /** Os aceites do health e os nomes dos vínculos, os mesmos de "Quem vê seus dados de saúde". */
    consents: HealthConsentsApi;
    period: HealthPeriod;
    onPeriod: (period: HealthPeriod) => void;
    now?: Date;
    /** Abre "Quem vê seus dados de saúde" (DEV-0337). */
    onOpenConsents: () => void;
    /** Abre "Conectar app de saúde" (DEV-0321). */
    onConnect: () => void;
}) {
    const [attempt, setAttempt] = useState(0);
    const locked = useIsFree() && plusOnly(period);
    const from = periodFrom(now, period);
    const key = `${period}:${locked}:${attempt}`;

    const summary = useBlock(locked ? idle : () => api.summary(period), key);
    const nutrition = useBlock(locked ? idle : () => api.nutrition(period), key);
    const training = useBlock(locked ? idle : () => progress.training(from), `${key}:${from}`);
    const body = useBlock(locked ? idle : () => progress.body(), key);
    // Os nomes vêm do client-service: sem eles, cada linha fica com o tipo do profissional, como na tela dos aceites.
    const who = useBlock(
        () => Promise.all([consents.consents(), consents.links().catch(() => undefined)]),
        `who:${attempt}`,
    );
    const failed = Boolean(summary.error ?? nutrition.error ?? training.error ?? body.error ?? who.error);

    return (
        <Screen title="Saúde">
            <Choices
                label="Período"
                options={HEALTH_PERIODS.map(({ value, label }) => ({ value, label }))}
                selected={[period]}
                onToggle={onPeriod}
            />
            {failed ? (
                <Button onPress={() => setAttempt((current) => current + 1)}>Tentar de novo</Button>
            ) : null}

            {locked ? (
                <PlusNotice>
                    Mês e 12 semanas: veja a tendência do seu sono e da sua atividade ao longo do tempo.
                </PlusNotice>
            ) : (
                <>
                    <HealthBlocks block={summary} period={period} onConnect={onConnect} />
                    <Card accessibilityLabel="Cruzando com o FitHub">
                        <Text variant="subtitle" accessibilityRole="header">
                            Cruzando com o FitHub
                        </Text>
                        <Row label="Treinos feitos" block={training} text={trainingText} />
                        <Row
                            label="Dieta seguida"
                            block={nutrition}
                            text={(data) => dietText(data.days ?? [])}
                        />
                        <Row
                            label="Proteína (estimada)"
                            block={nutrition}
                            text={(data) => proteinText(data.days ?? [])}
                        />
                        <Row label="Peso" block={body} text={(data) => weightText(data, from)} />
                    </Card>
                </>
            )}

            <Card>
                <Text variant="subtitle" accessibilityRole="header">
                    Quem vê
                </Text>
                {who.error ? <Alert>{who.error}</Alert> : null}
                {!who.data && !who.error ? (
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Carregando quem vê seus dados…
                    </Text>
                ) : null}
                {who.data
                    ? consentRows(who.data[0].consents ?? [], who.data[1]).map((row) => (
                          <View key={row.linkId} style={styles.row}>
                              <Text style={styles.rowLabel}>
                                  {row.name ?? PROFESSIONAL_LABELS[row.type ?? ''] ?? 'Profissional'}
                              </Text>
                              <Badge tone={row.granted ? 'accent' : 'neutral'}>
                                  {row.granted ? 'ligado' : 'desligado'}
                              </Badge>
                          </View>
                      ))
                    : null}
                {who.data && (who.data[0].consents ?? []).length === 0 ? (
                    <Text color="textSecondary">Nenhum profissional vinculado.</Text>
                ) : null}
                <Text variant="secondary" color="textSecondary">
                    Seu personal ou sua nutricionista só vê seus dados de saúde se você aceitar.
                </Text>
                <Button onPress={onOpenConsents}>Escolher quem vê</Button>
            </Card>
        </Screen>
    );
}

/**
 * Os cartões do health-service: passos (com a distância), sono, frequência cardíaca e atividades. Carregando, com erro
 * ou sem nenhum dado, um cartão só diz isso; o vazio só aparece com a resposta em mãos.
 */
function HealthBlocks({
    block,
    period,
    onConnect,
}: {
    block: Block<HealthSummary>;
    period: HealthPeriod;
    onConnect: () => void;
}) {
    const summary = block.data;
    if (block.error) {
        return (
            <Card>
                <Alert>{block.error}</Alert>
            </Card>
        );
    }
    if (!summary) {
        return (
            <Card>
                <Text accessibilityLiveRegion="polite" color="textSecondary">
                    Carregando os dados de saúde…
                </Text>
            </Card>
        );
    }
    if (!hasHealthData(summary)) {
        return (
            <Card>
                {summary.lastSyncedAt ? (
                    <EmptyState
                        title="Sem dados de saúde no período"
                        message="Os passos, o sono e o coração aparecem aqui quando o app de saúde tiver dados deste período."
                    />
                ) : (
                    <EmptyState
                        title="Ainda sem dados de saúde"
                        message="Conecte o app de saúde para ver aqui seus passos, seu sono e seu coração."
                        action={{ label: 'Conectar app de saúde', onPress: onConnect }}
                    />
                )}
            </Card>
        );
    }

    const steps = stepsSeries(summary);
    const distance = summary.averages?.distanceMeters;
    const phone = phoneOnly(summary);
    const heart = heartRows(summary);
    const activities = activityRows(summary);
    return (
        <>
            <Card>
                <Chart series={steps} tone="accent" />
                {distance !== undefined ? (
                    <Text
                        accessibilityLabel={`Distância, média de ${kilometers(distance)} quilômetros por dia`}
                    >
                        Distância: {kilometers(distance)} km por dia
                    </Text>
                ) : null}
            </Card>
            {phone ? (
                <Card>
                    <Text color="textSecondary">
                        Sem relógio? Passos e distância vêm só do celular; sono e coração aparecem quando
                        houver dados.
                    </Text>
                </Card>
            ) : (
                <Card>
                    <Chart series={sleepSeries(summary)} tone="strong" />
                </Card>
            )}
            {heart.length > 0 ? (
                <Card>
                    <Text variant="subtitle" accessibilityRole="header">
                        Frequência cardíaca
                    </Text>
                    {heart.map((row) => (
                        <View key={row.label} style={styles.row} accessible accessibilityLabel={row.spoken}>
                            <Text style={styles.rowLabel}>{row.label}</Text>
                            <Text variant="bodyStrong" tabular>
                                {row.value}
                            </Text>
                        </View>
                    ))}
                </Card>
            ) : null}
            <Card>
                <Text variant="subtitle" accessibilityRole="header">
                    Atividades {periodName(period)}
                </Text>
                {activities.length === 0 ? (
                    <Text color="textSecondary">Nenhuma atividade registrada no período.</Text>
                ) : (
                    activities.map((row) => (
                        <View key={row.name} style={styles.row}>
                            <Text style={styles.rowLabel}>{row.name}</Text>
                            <Text variant="bodyStrong" tabular>
                                {sessionsText(row.sessions)} · {durationText(row.minutes)}
                            </Text>
                        </View>
                    ))
                )}
            </Card>
        </>
    );
}

/** Uma linha do "Cruzando com o FitHub", com o estado da leitura dela: carregando, erro ou o valor. */
function Row<T>({ label, block, text }: { label: string; block: Block<T>; text: (data: T) => string }) {
    const value =
        block.data !== undefined ? text(block.data) : block.error ? 'Não foi possível carregar' : '…';
    return (
        <View
            style={styles.row}
            accessible
            accessibilityLabel={`${label}, ${value === '…' ? 'carregando' : value}`}
        >
            <Text style={styles.rowLabel}>{label}</Text>
            <Text variant="bodyStrong" tabular color={block.error ? 'textSecondary' : 'text'}>
                {value}
            </Text>
        </View>
    );
}

/**
 * Gráfico de barras do painel, em `View` (sem biblioteca): uma barra por dia ou por bloco de 7 dias, da altura do valor
 * sobre o maior do período. O dia sem dado fica com um traço no divisor, nunca uma barra de zero. É desenho: a média vai
 * no título, e o resumo em texto (média, maior dia e quantos dias com dados) vem escrito embaixo, para todos.
 */
function Chart({ series, tone }: { series: BarSeries; tone: 'accent' | 'strong' }) {
    const chartStyles = useStyles(makeChartStyles);
    const colors = useColors();
    const max = Math.max(0, ...series.values.map((value) => value ?? 0));
    const fill = tone === 'accent' ? colors.accent : colors.onAccentSoft;
    return (
        <View style={chartStyles.block}>
            <Text variant="subtitle" accessibilityRole="header">
                {series.title}
            </Text>
            {series.averageText ? (
                <Text variant="secondary" color="textSecondary">
                    {series.averageText}
                </Text>
            ) : null}
            <View
                style={chartStyles.bars}
                accessible
                accessibilityRole="image"
                accessibilityLabel={`Gráfico de ${series.title.toLowerCase()}`}
                testID="bar-chart"
            >
                {series.values.map((value, index) => (
                    <View key={index} style={chartStyles.slot}>
                        {value === undefined || max === 0 ? (
                            <View testID="bar-missing" style={chartStyles.missing} />
                        ) : (
                            <View
                                testID="bar"
                                style={[
                                    chartStyles.bar,
                                    { height: `${Math.max(4, (value / max) * 100)}%`, backgroundColor: fill },
                                ]}
                            />
                        )}
                    </View>
                ))}
            </View>
            <Text variant="secondary" color="textSecondary">
                {series.summary}
            </Text>
        </View>
    );
}

const CHART_HEIGHT = space[10] + space[8];

const makeChartStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        block: { gap: space[2] },
        bars: { height: CHART_HEIGHT, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
        slot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
        bar: { borderTopLeftRadius: radius.sm / 2, borderTopRightRadius: radius.sm / 2 },
        missing: { height: 2, backgroundColor: colors.divider },
    });

const styles = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
    rowLabel: { flex: 1 },
});
