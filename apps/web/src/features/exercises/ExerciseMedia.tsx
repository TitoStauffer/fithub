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
            <GroupIcon size={Math.round(side * 0.4)} />
            {label && side >= 96 ? <span className="text-xs font-medium">{label}</span> : null}
        </div>
    );
}

/** Halter de traço, no estilo dos ícones do guia; decorativo, o rótulo fica no quadro. */
function GroupIcon({ size }: { size: number }) {
    return (
        <svg
            data-testid="exercise-group-icon"
            aria-hidden="true"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
        </svg>
    );
}
