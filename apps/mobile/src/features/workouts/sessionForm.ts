import type { RecordedSet, SessionItem } from '../../lib/api';
import { formatKg, setsAndReps } from './workoutsApi';

/**
 * O estado de um exercício na sessão (DEV-0252): feito (todas as séries registradas), agora (o que está na tela) ou a
 * fazer. A tela mostra cada um com forma e texto, não só com a cor.
 */
export type ExerciseState = 'done' | 'current' | 'todo';

/** A etiqueta de cada estado, também lida pelo leitor de tela. */
export const EXERCISE_STATE_LABELS: Record<ExerciseState, string> = {
    done: 'Feito',
    current: 'Agora',
    todo: 'A fazer',
};

export function exerciseState(item: SessionItem, current: boolean): ExerciseState {
    const sets = item.sets ?? 0;
    if (sets > 0 && (item.recorded?.length ?? 0) >= sets) return 'done';
    return current ? 'current' : 'todo';
}

/** O detalhe do exercício no estado: as séries feitas, a série da vez ou o prescrito, com a carga quando houver. */
export function exerciseDetail(item: SessionItem, state: ExerciseState): string {
    const sets = item.sets ?? 0;
    const recorded = item.recorded?.length ?? 0;
    if (state === 'done') return `${recorded} de ${sets} séries`;
    if (state === 'current') return `série ${Math.min(recorded + 1, sets)} de ${sets}`;
    return [setsAndReps(item), item.loadKg == null ? '' : formatKg(item.loadKg)].filter(Boolean).join(' · ');
}

/** Valores da série como a tela mostra: texto, para o aluno poder ajustar. */
export interface SetDraft {
    load: string;
    reps: string;
}

/** Carga com vírgula, como o aluno digita: 42.5 vira "42,5". */
export function loadText(value: number | null | undefined): string {
    return String(value ?? 0).replace('.', ',');
}

/** "42,5" ou "42.5" em número; vazio, negativo, notação científica ou outro texto, `undefined`. */
export function parseLoad(text: string): number | undefined {
    const trimmed = text.trim();
    return /^\d+([.,]\d+)?$/.test(trimmed) ? Number(trimmed.replace(',', '.')) : undefined;
}

export function parseReps(text: string): number | undefined {
    return /^\d+$/.test(text.trim()) ? Number(text.trim()) : undefined;
}

/** O passo do ajuste rápido de carga: a menor anilha comum, 2,5 kg (1,25 de cada lado da barra). */
export const LOAD_STEP = 2.5;

/** A carga um passo acima ou abaixo, nunca negativa; texto que não é número parte do zero (DEV-0198). */
export function nudgeLoad(text: string, direction: 1 | -1): string {
    const next = Math.max(0, (parseLoad(text) ?? 0) + direction * LOAD_STEP);
    return loadText(Math.round(next * 100) / 100);
}

/** As repetições uma acima ou abaixo, nunca negativas. */
export function nudgeReps(text: string, direction: 1 | -1): string {
    return String(Math.max(0, (parseReps(text) ?? 0) + direction));
}

/** As séries do último treino com o exercício feito: o do item ou a alternativa escolhida. */
export function lastSets(item: SessionItem, exerciseId: string | undefined): RecordedSet[] {
    if (!exerciseId || exerciseId === item.exercise?.id) return item.last ?? [];
    return item.alternativesLast?.find((each) => each.exerciseId === exerciseId)?.sets ?? [];
}

/**
 * O que vem preenchido na série: o último treino do exercício (a mesma série, ou a última feita); sem ele, o
 * prescrito, com o mínimo da faixa (8–12 vem 8) e a carga sugerida (sem carga, 0).
 */
export function prefill(item: SessionItem, setNumber: number, exerciseId: string | undefined): SetDraft {
    const last = lastSets(item, exerciseId);
    const previous = last.find((each) => each.setNumber === setNumber) ?? last[last.length - 1];
    if (previous) return { load: loadText(previous.loadKg), reps: String(previous.reps ?? 0) };
    return { load: loadText(item.loadKg), reps: String(item.repsMin ?? 0) };
}

/**
 * "Da última vez: 40 kg × 10" (DEV-0340): a mesma série do último treino do exercício, ou a última feita nele. Sem
 * último treino, nada; o pré-preenchido então é o prescrito, e a tela não diz que é da última vez.
 */
export function lastTimeText(
    item: SessionItem,
    setNumber: number,
    exerciseId: string | undefined,
): string | undefined {
    const last = lastSets(item, exerciseId);
    const previous = last.find((each) => each.setNumber === setNumber) ?? last[last.length - 1];
    if (!previous) return undefined;
    return `Da última vez: ${loadText(previous.loadKg)} kg × ${previous.reps ?? 0}`;
}

/** As séries do item ainda sem registro, em ordem: a primeira é a da vez (DEV-0340). */
export function pendingSets(item: SessionItem): number[] {
    return Array.from({ length: item.sets ?? 0 }, (_, each) => each + 1).filter(
        (setNumber) => !item.recorded?.some((each) => each.setNumber === setNumber),
    );
}

export const FEELING_LABELS: Record<string, string> = {
    '1': 'Muito fácil',
    '2': 'Fácil',
    '3': 'Moderado',
    '4': 'Difícil',
    '5': 'Exaustivo',
};
