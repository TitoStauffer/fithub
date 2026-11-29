import type { ActivePlan, MealPlanToday, SessionSummary } from '../../lib/api';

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
    DONE: 'feita',
    PARTIAL: 'parcial',
    SKIPPED: 'não feita',
    NEXT: 'próxima',
    LATER: undefined,
};

/** O apoio da linha da refeição: "12:30 · próxima", "feita" ou só o horário. */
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
