import {
    fetchMyDailyNutrition,
    fetchMyHealthSummary,
    type BodySeries,
    type DailyNutrition,
    type DailyNutritionEntry,
    type HealthPeriod,
    type HealthSummary,
    type HealthSummaryTotals,
    type TrainingProgress,
} from '../../lib/api';
import type { ApiFetch } from '../../lib/apiFetch';
import { formatNumber } from '../progress/progressApi';
import { integer, sleepSpoken, sleepText } from './healthDay';

/**
 * O que o painel "Saúde" (DEV-0324) lê além do que a Evolução já lê: o resumo do health-service e a proteína e a adesão
 * por dia do nutrition (DEV-0325). Os treinos e o peso vêm da `ProgressApi`, e o "Quem vê", da `HealthConsentsApi`.
 * Cada serviço pelo próprio endpoint, sem um chamar o outro (ADR-019, item 7).
 */
export interface HealthPanelApi {
    summary(period: HealthPeriod): Promise<HealthSummary>;
    nutrition(period: HealthPeriod): Promise<DailyNutrition>;
}

export function healthPanelApiFrom(apiFetch: ApiFetch): HealthPanelApi {
    return {
        summary: (period) => fetchMyHealthSummary(apiFetch, period),
        nutrition: (period) => fetchMyDailyNutrition(apiFetch, period),
    };
}

/** Os períodos do painel, como os do health-service (ADR-019, item 8), com quantos dias cada um cobre. */
export const HEALTH_PERIODS = [
    { value: 'week', label: 'Semana', days: 7, of: 'da semana' },
    { value: 'month', label: 'Mês', days: 30, of: 'do mês' },
    { value: '12w', label: '12 semanas', days: 84, of: 'das 12 semanas' },
] as const satisfies readonly { value: HealthPeriod; label: string; days: number; of: string }[];

function periodOf(period: HealthPeriod) {
    return HEALTH_PERIODS.find((item) => item.value === period) ?? HEALTH_PERIODS[0];
}

/** "da semana", "do mês" ou "das 12 semanas". */
export function periodName(period: HealthPeriod): string {
    return periodOf(period).of;
}

/** No grátis, só a semana; o mês e as 12 semanas são do Plus (ADR-019, item 8). */
export function plusOnly(period: HealthPeriod): boolean {
    return period !== 'week';
}

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * O primeiro dia do período que termina hoje, em aaaa-mm-dd no fuso do aparelho, para os treinos e o peso. A janela do
 * health e do nutrition é a de São Paulo; a diferença só aparece perto da meia-noite em outro fuso.
 */
export function periodFrom(now: Date, period: HealthPeriod): string {
    const days = periodOf(period).days;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
    return `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
}

/** "13/12", sem Intl (nem todo motor do aparelho traz pt-BR). */
function shortDay(isoDay: string | undefined): string {
    const [, month, day] = (isoDay ?? '').split('-');
    return `${day}/${month}`;
}

/** Um gráfico de barras do painel: o valor de cada dia (ou bloco de 7 dias) e como escrever e falar. */
export interface BarSeries {
    title: string;
    /** O valor de cada barra, do mais antigo para o mais novo; sem dado, `undefined` (nunca zero). */
    values: (number | undefined)[];
    /** A média por dia do período, que a API calcula só com os dias com a métrica. */
    average?: number;
    /** O texto da média, como aparece no título: "média de 8.210 por dia". */
    averageText?: string;
    /** O resumo em texto para quem não vê as barras. */
    summary: string;
}

type Block = { name: string; plural: string };

const DAY: Block = { name: 'dia', plural: 'dias' };
const WEEK: Block = { name: 'semana', plural: 'semanas' };

function blockOf(summary: HealthSummary): Block {
    return summary.grouping === 'WEEK' ? WEEK : DAY;
}

/** Quando foi o dia ou o bloco: "em 13/12" ou "de 07/12 a 13/12". */
function when(total: HealthSummaryTotals, block: Block): string {
    return block === WEEK
        ? `de ${shortDay(total.from)} a ${shortDay(total.to)}`
        : `em ${shortDay(total.from)}`;
}

/**
 * O resumo em texto de um gráfico: a média do período, o maior dia (ou semana) e quantos tiveram dado. Dia sem o valor
 * não conta como zero.
 */
function seriesSummary(
    title: string,
    totals: HealthSummaryTotals[],
    read: (total: HealthSummaryTotals) => number | undefined,
    average: string | undefined,
    say: (value: number) => string,
    block: Block,
): string {
    const top = totals.reduce<HealthSummaryTotals | undefined>((best, total) => {
        const value = read(total);
        if (value === undefined) return best;
        return best && (read(best) ?? 0) >= value ? best : total;
    }, undefined);
    const topValue = top ? read(top) : undefined;
    if (!top || topValue === undefined || average === undefined) return `${title}: sem dados no período.`;
    const withData = totals.filter((total) => read(total) !== undefined).length;
    return (
        `${title}: ${average}. Maior ${block.name}: ${say(topValue)} ${when(top, block)}. ` +
        `${withData} de ${totals.length} ${block.plural} com dados.`
    );
}

/** Os passos por dia (semana e mês) ou somados por semana (12 semanas), com a média por dia do período. */
export function stepsSeries(summary: HealthSummary): BarSeries {
    const totals = summary.totals ?? [];
    const block = blockOf(summary);
    const title = block === WEEK ? 'Passos por semana' : 'Passos por dia';
    const average = summary.averages?.steps;
    const averageText = average === undefined ? undefined : `média de ${integer(average)} por dia`;
    return {
        title,
        values: totals.map((total) => total.steps),
        average,
        averageText,
        summary: seriesSummary(title, totals, (total) => total.steps, averageText, integer, block),
    };
}

/** O sono por noite: na semana e no mês, de cada dia; nas 12 semanas, a média das noites com sono de cada bloco. */
export function sleepSeries(summary: HealthSummary): BarSeries {
    const totals = summary.totals ?? [];
    const block = blockOf(summary);
    const title = 'Sono por noite';
    const average = summary.averages?.sleep?.totalMinutes;
    const read = (total: HealthSummaryTotals) => total.sleep?.totalMinutes;
    return {
        title,
        values: totals.map(read),
        average,
        averageText: average === undefined ? undefined : `média de ${sleepText(average)}`,
        summary: seriesSummary(
            title,
            totals,
            read,
            average === undefined ? undefined : `média de ${sleepSpoken(average)}`,
            sleepSpoken,
            block,
        ),
    };
}

/**
 * Alguma métrica de saúde no período. Sem nenhuma, o painel diz que ainda não há dados. A API deixa de fora a métrica
 * sem dado, e a lista de atividades vazia é um dia sincronizado sem atividade: já é dado.
 */
export function hasHealthData(summary: HealthSummary): boolean {
    return (summary.totals ?? []).some(({ from: _from, to: _to, ...metrics }) =>
        Object.values(metrics).some((value) => value !== undefined),
    );
}

/** Sem sono e sem coração no período (só o celular, sem relógio): o painel fica com passos, distância e atividades. */
export function phoneOnly(summary: HealthSummary): boolean {
    return (summary.totals ?? []).every(
        (total) => total.sleep === undefined && total.heartRate === undefined,
    );
}

/**
 * O nome em português de cada tipo de atividade, a mesma tabela da web (`apps/web/src/features/health/healthFormat.ts`):
 * o app manda o tipo normalizado (`normalizeActivityType`), e o que não está aqui é "Outra atividade", nunca o código.
 */
const ACTIVITY_NAMES = new Map<string, string>(
    Object.entries({
        running: 'Corrida',
        running_treadmill: 'Corrida na esteira',
        walking: 'Caminhada',
        hiking: 'Trilha',
        cycling: 'Ciclismo',
        biking: 'Ciclismo',
        biking_stationary: 'Bicicleta ergométrica',
        swimming: 'Natação',
        swimming_pool: 'Natação',
        swimming_open_water: 'Natação',
        strength_training: 'Musculação',
        weightlifting: 'Musculação',
        traditional_strength_training: 'Musculação',
        functional_strength_training: 'Treino funcional',
        high_intensity_interval_training: 'HIIT',
        calisthenics: 'Calistenia',
        cross_training: 'Cross training',
        elliptical: 'Elíptico',
        rowing: 'Remo',
        rowing_machine: 'Remo ergométrico',
        stair_climbing: 'Escada',
        stair_climbing_machine: 'Escada ergométrica',
        yoga: 'Ioga',
        pilates: 'Pilates',
        stretching: 'Alongamento',
        flexibility: 'Alongamento',
        dancing: 'Dança',
        boxing: 'Boxe',
        martial_arts: 'Artes marciais',
        soccer: 'Futebol',
        basketball: 'Basquete',
        volleyball: 'Vôlei',
        tennis: 'Tênis',
    }),
);

export function activityName(type: string | undefined): string {
    return ACTIVITY_NAMES.get(type ?? '') ?? 'Outra atividade';
}

/** Uma linha das atividades do período: o nome traduzido, as sessões e os minutos somados. */
export interface ActivityRow {
    name: string;
    sessions: number;
    minutes: number;
}

/**
 * As atividades do período por tipo, somadas em todos os dias (ou blocos), da que teve mais minutos para a que teve
 * menos. Tipos com o mesmo nome em português (os sem tradução, por exemplo) ficam numa linha só.
 */
export function activityRows(summary: HealthSummary): ActivityRow[] {
    const byName = new Map<string, ActivityRow>();
    for (const total of summary.totals ?? []) {
        for (const activity of total.activities ?? []) {
            const name = activityName(activity.type);
            const row = byName.get(name) ?? { name, sessions: 0, minutes: 0 };
            byName.set(name, {
                name,
                sessions: row.sessions + (activity.sessions ?? 0),
                minutes: row.minutes + (activity.minutes ?? 0),
            });
        }
    }
    return [...byName.values()].sort((a, b) => b.minutes - a.minutes);
}

/** "1 h 20 min" ou "45 min". */
export function durationText(minutes: number): string {
    const rounded = Math.round(minutes);
    const hours = Math.floor(rounded / 60);
    return hours > 0 ? `${hours} h ${rounded % 60} min` : `${rounded} min`;
}

/** "1 sessão" ou "3 sessões". */
export function sessionsText(sessions: number): string {
    return `${sessions} ${sessions === 1 ? 'sessão' : 'sessões'}`;
}

/** Uma linha do coração: o rótulo, o valor como aparece e como o leitor de tela o diz. */
export interface HeartRow {
    label: string;
    value: string;
    spoken: string;
}

/**
 * A frequência cardíaca do período (decisão do Tito em 13/12/2026): a de repouso primeiro, depois a média, a mínima e
 * a máxima, só as que vieram.
 */
export function heartRows(summary: HealthSummary): HeartRow[] {
    const heart = summary.averages?.heartRate ?? {};
    const rows: [string, string, number | undefined][] = [
        ['Repouso', 'Frequência cardíaca de repouso', heart.resting],
        ['Média', 'Frequência cardíaca média', heart.average],
        ['Mínima', 'Frequência cardíaca mínima', heart.minimum],
        ['Máxima', 'Frequência cardíaca máxima', heart.maximum],
    ];
    return rows.flatMap(([label, spokenLabel, value]) =>
        value === undefined
            ? []
            : [
                  {
                      label,
                      value: `${integer(value)} bpm`,
                      spoken: `${spokenLabel}, ${integer(value)} batimentos por minuto`,
                  },
              ],
    );
}

/** "Treinos feitos" do training: os feitos sobre os esperados do período (DEV-0091). */
export function trainingText(progress: TrainingProgress): string {
    const adherence = progress.adherence;
    if (adherence?.percent === undefined) return 'Sem ficha no período';
    // Esperado abaixo de 1 treino (ficha publicada há pouco) não vira "0 de 0,4" (DEV-0191).
    if ((adherence.expected ?? 0) < 1) return `${adherence.done ?? 0} feitos`;
    return `${adherence.done ?? 0} de ${formatNumber(adherence.expected ?? 0)}`;
}

/** A média dos dias (ou blocos) com o valor; sem nenhum, nada. Dia sem dado não entra como zero. */
function mean(values: (number | undefined)[]): number | undefined {
    const present = values.filter((value): value is number => value !== undefined);
    return present.length > 0 ? present.reduce((sum, value) => sum + value, 0) / present.length : undefined;
}

/** "Dieta seguida": a média da adesão dos dias com plano em vigor (DEV-0325). */
export function dietText(days: DailyNutritionEntry[]): string {
    const average = mean(days.map((day) => day.adherence));
    return average === undefined ? 'Sem plano alimentar no período' : `${Math.round(average)}%`;
}

/** "Proteína (estimada)": a média dos dias com refeição marcada (DEV-0325). */
export function proteinText(days: DailyNutritionEntry[]): string {
    const average = mean(days.map((day) => day.proteinG));
    return average === undefined ? 'Sem refeição marcada no período' : `${Math.round(average)} g/dia`;
}

/**
 * "Peso" do client-service: a variação entre a primeira e a última pesagem do período, ou a única pesagem. O sinal vai
 * escrito ("−1,2 kg"), nunca só pela cor.
 */
export function weightText(series: BodySeries, from: string): string {
    // Da pesagem mais antiga para a mais nova, pela data: a variação não depende da ordem da resposta.
    const points = (series.weightKg ?? [])
        .filter((point) => point.value !== undefined && (point.date ?? '') >= from)
        .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
    if (points.length === 0) return 'Sem pesagem no período';
    const first = points[0]!.value ?? 0;
    const last = points[points.length - 1]!.value ?? 0;
    if (points.length === 1) return `${formatNumber(last)} kg`;
    const delta = Math.round((last - first) * 10) / 10;
    const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
    return `${sign}${formatNumber(Math.abs(delta))} kg`;
}
