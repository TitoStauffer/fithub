import type {
    ActivePlan,
    ClientWorkoutItem,
    MealPlanToday,
    SessionSummary,
    TrainingProgress,
} from '../../lib/api';

/** Um exercício do treino de hoje no cartão (DEV-0251): o nome, as séries e a carga da última vez, quando houver. */
export interface WorkoutLine {
    key: string;
    name: string;
    sets: string;
    lastLoadKg?: number;
}

/** Os exercícios da próxima divisão da ficha, na ordem dela, com a carga da última vez de cada um. */
export function workoutLines(plan: ActivePlan, loads: Record<string, number>): WorkoutLine[] {
    const division = plan.divisions?.find((each) => each.position === plan.nextDivision);
    return (division?.items ?? []).map((item, index) => {
        const id = item.exercise?.id ?? '';
        return {
            key: `${index}:${id}`,
            name: item.exercise?.name ?? 'Exercício',
            sets: setsText(item),
            lastLoadKg: id ? loads[id] : undefined,
        };
    });
}

/** As séries e as repetições prescritas: "4 × 10–12", "3 × 12" ou, sem repetições, "3 séries". */
export function setsText(item: ClientWorkoutItem): string {
    if (!item.sets) return '';
    const { repsMin, repsMax } = item;
    if (repsMin === undefined) return `${item.sets} séries`;
    const reps = repsMax === undefined || repsMax === repsMin ? `${repsMin}` : `${repsMin}–${repsMax}`;
    return `${item.sets} × ${reps}`;
}

/** A carga máxima do último treino de cada exercício no período, pelo id dele. */
export function lastLoads(progress: TrainingProgress | undefined): Record<string, number> {
    const loads: Record<string, number> = {};
    for (const exercise of progress?.exercises ?? []) {
        const withLoad = (exercise.points ?? []).filter((point) => point.maxLoadKg !== undefined);
        const last = withLoad[withLoad.length - 1];
        if (exercise.exerciseId && last?.maxLoadKg !== undefined) loads[exercise.exerciseId] = last.maxLoadKg;
    }
    return loads;
}

/** Quando foi o último treino finalizado: hoje, ontem ou a data, com a letra da divisão. */
export function lastWorkoutText(sessions: SessionSummary[], now: Date): string {
    const last = sessions.find((session) => session.finishedAt);
    if (!last?.finishedAt) return 'Nenhum treino finalizado ainda.';
    const finished = new Date(last.finishedAt);
    const dayOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const days = Math.round((dayOf(now) - dayOf(finished)) / 86_400_000);
    const pad = (value: number) => String(value).padStart(2, '0');
    const when =
        days === 0
            ? 'hoje'
            : days === 1
              ? 'ontem'
              : `${pad(finished.getDate())}/${pad(finished.getMonth() + 1)}`;
    const which = last.divisionLetter ? ` (Treino ${last.divisionLetter})` : '';
    return `Último treino: ${when}${which}`;
}

/** Saudação pelo período do dia, no fuso do aparelho: manhã até 11h59, tarde até 17h59, noite no resto. */
export function greeting(now: Date, fullName: string | undefined): string {
    const hour = now.getHours();
    const period = hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite';
    const firstName = (fullName ?? '').trim().split(/\s+/)[0];
    return firstName ? `${period}, ${firstName}` : period;
}

/** A ficha do cartão da tela Hoje: a que tem treino em andamento ou, sem nenhuma, a primeira. */
export function featuredPlan(plans: ActivePlan[]): ActivePlan | undefined {
    return plans.find((plan) => plan.openSessionId) ?? plans[0];
}

/** O próximo treino da ficha: letra, nome da divisão e quantos exercícios tem. */
export function nextWorkout(plan: ActivePlan) {
    const division = plan.divisions?.find((each) => each.position === plan.nextDivision);
    return {
        letter: plan.nextDivisionLetter ?? '',
        name: division?.name?.trim() ?? '',
        exercises: division?.items?.length ?? 0,
    };
}

/** A frase do tom de voz sobre o treino de hoje, embaixo da saudação. */
export function workoutPhrase(plan: ActivePlan | undefined): string | undefined {
    if (!plan) return undefined;
    if (plan.openSessionId) return 'Seu treino está em andamento.';
    const { letter, name } = nextWorkout(plan);
    if (name) return `Hoje é dia de ${name.toLocaleLowerCase('pt-BR')}.`;
    return letter ? `O treino ${letter} está te esperando.` : undefined;
}

export type MealState = 'DONE' | 'PARTIAL' | 'SKIPPED' | 'NEXT' | 'LATER';

export interface TimelineMeal {
    position: number;
    name: string;
    time?: string;
    state: MealState;
}

const STATE_LABELS: Record<MealState, string | undefined> = {
    DONE: 'comi tudo',
    PARTIAL: 'parcial',
    SKIPPED: 'não comi',
    NEXT: 'próxima',
    LATER: undefined,
};

/** O apoio da linha da refeição: "12:30 · próxima", "comi tudo" ou só o horário. */
export function mealDetail(meal: TimelineMeal): string {
    return [meal.time, STATE_LABELS[meal.state]].filter(Boolean).join(' · ');
}

/**
 * As refeições de hoje em ordem, com o estado: o registro do dia quando existe; sem registro, a primeira pendente é a
 * próxima e as outras ficam para mais tarde.
 */
export function mealTimeline(today: MealPlanToday): TimelineMeal[] {
    const logs = new Map((today.logs ?? []).map((log) => [log.mealPosition, log.status]));
    let nextFound = false;
    return [...(today.plan?.meals ?? [])]
        .sort((first, second) => (first.position ?? 0) - (second.position ?? 0))
        .map((meal) => {
            const logged = logs.get(meal.position);
            let state: MealState;
            if (logged === 'DONE' || logged === 'PARTIAL' || logged === 'SKIPPED') state = logged;
            else if (!nextFound) {
                state = 'NEXT';
                nextFound = true;
            } else state = 'LATER';
            return {
                position: meal.position ?? 0,
                name: meal.name ?? 'Refeição',
                time: meal.suggestedTime,
                state,
            };
        });
}

const pad = (value: number) => String(value).padStart(2, '0');
const isoDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Os sete dias da semana de hoje, de segunda a domingo, em aaaa-mm-dd no fuso do aparelho. */
export function weekDays(now: Date): string[] {
    const sinceMonday = (now.getDay() + 6) % 7;
    return Array.from({ length: 7 }, (_, index) =>
        isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - sinceMonday + index)),
    );
}

/** Os dias da semana com pelo menos um treino finalizado, pela data local do fim do treino. */
export function trainedDays(sessions: SessionSummary[], days: string[]): Set<string> {
    const week = new Set(days);
    return new Set(
        sessions
            .map((session) => (session.finishedAt ? isoDay(new Date(session.finishedAt)) : ''))
            .filter((day) => week.has(day)),
    );
}

export const WEEKDAY_LETTERS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'] as const;
export const WEEKDAY_NAMES = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'] as const;
