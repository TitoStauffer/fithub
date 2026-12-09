import { BicepsFlexed, Footprints, PersonStanding } from 'lucide-react';

import type { MuscleGroup } from '@/lib/trainingApi';

import { muscleLabel } from './exerciseForm';
import { hostedGifUrl, type ExerciseMediaSource } from './mediaUrl';

/** O único tamanho do GIF do exercises-dataset: a tela nunca o estica além disso (ADR-018). */
export const GIF_SIZE = 180;

/**
 * A mídia do exercício (DEV-0209): o GIF do catálogo, com o crédito que a licença pede, ou, sem GIF, o ícone do
 * grupo muscular no destaque suave. O tamanho vem de quem usa, até o do GIF.
 */
export function ExerciseMedia({
    exercise,
    size = GIF_SIZE,
}: {
    exercise: ExerciseMediaSource;
    size?: number;
}) {
    const side = Math.min(size, GIF_SIZE);
    const gif = hostedGifUrl(exercise.mediaUrl);
    const name = exercise.name ?? 'exercício';

    if (gif) {
        const author = exercise.attribution?.mediaAuthor;
        return (
            <figure className="m-0 shrink-0 space-y-1" style={{ width: side }}>
                <img
                    src={gif}
                    alt={`Execução de ${name}`}
                    width={side}
                    height={side}
                    loading="lazy"
                    className="rounded-md bg-card object-contain"
                    style={{ width: side, height: side }}
                />
                {author ? (
                    <figcaption className="text-xs text-muted-foreground">© {author}</figcaption>
                ) : null}
            </figure>
        );
    }

    const group = exercise.muscleGroups?.[0];
    const label = group ? muscleLabel(group) : undefined;
    return (
        <div
            role="img"
            aria-label={label ? `Sem vídeo; grupo: ${label}` : 'Sem vídeo'}
            className="flex shrink-0 flex-col items-center justify-center gap-1 rounded-md bg-accent text-accent-foreground"
            style={{ width: side, height: side }}
        >
            <GroupIcon group={group} size={Math.round(side * 0.4)} />
            {label && side >= 96 ? <span className="text-xs font-medium">{label}</span> : null}
        </div>
    );
}

// O Lucide não tem um desenho por músculo: braço para o tronco de cima, pés para as pernas, o corpo para o resto,
// como no app (DEV-0208).
const LEGS: readonly MuscleGroup[] = ['GLUTES', 'QUADRICEPS', 'HAMSTRINGS', 'ADDUCTORS', 'CALVES'];
const CORE: readonly MuscleGroup[] = ['ABS', 'LOWER_BACK', 'NECK', 'FULL_BODY'];

/** O ícone da família do grupo, decorativo (o rótulo fica no quadro); o data-testid diz qual saiu. */
function GroupIcon({ group, size }: { group?: MuscleGroup; size: number }) {
    const props = { size, 'aria-hidden': true } as const;
    if (group && LEGS.includes(group))
        return <Footprints {...props} data-testid="exercise-group-icon-legs" />;
    if (!group || CORE.includes(group))
        return <PersonStanding {...props} data-testid="exercise-group-icon-body" />;
    return <BicepsFlexed {...props} data-testid="exercise-group-icon-arms" />;
}
