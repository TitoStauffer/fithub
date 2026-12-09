import { Image } from 'expo-image';
import BicepsFlexed from 'lucide-react-native/icons/biceps-flexed';
import Footprints from 'lucide-react-native/icons/footprints';
import PersonStanding from 'lucide-react-native/icons/person-standing';
import { StyleSheet, View } from 'react-native';

import type { ClientExercise } from '../../lib/api';
import { type ColorRoles, radius, space, Text, useColors, useStyles } from '../../ui';
import { trainingApiUrl } from '../auth/authConfig';

/** O único tamanho do GIF do exercises-dataset: a tela nunca o estica além disso (ADR-018). */
export const GIF_SIZE = 180;

/** Caminho do GIF do catálogo importado, servido no mesmo domínio da API (ADR-018, DEV-0207). */
const HOSTED_GIF = /^\/fithub-exercise-media\/[0-9a-f-]{36}\.gif$/;

type MuscleGroup = NonNullable<ClientExercise['muscleGroups']>[number];

const MUSCLE_LABELS: Record<MuscleGroup, string> = {
    CHEST: 'Peito',
    BACK: 'Costas',
    LOWER_BACK: 'Lombar',
    SHOULDERS: 'Ombros',
    BICEPS: 'Bíceps',
    TRICEPS: 'Tríceps',
    FOREARMS: 'Antebraços',
    ABS: 'Abdômen',
    GLUTES: 'Glúteos',
    QUADRICEPS: 'Quadríceps',
    HAMSTRINGS: 'Posteriores da coxa',
    ADDUCTORS: 'Adutores',
    CALVES: 'Panturrilhas',
    NECK: 'Pescoço',
    FULL_BODY: 'Corpo inteiro',
};

// O Lucide não tem um desenho por músculo: braço para o tronco de cima, pés para as pernas, o corpo para o resto.
const LEGS: readonly MuscleGroup[] = ['GLUTES', 'QUADRICEPS', 'HAMSTRINGS', 'ADDUCTORS', 'CALVES'];
const CORE: readonly MuscleGroup[] = ['ABS', 'LOWER_BACK', 'NECK', 'FULL_BODY'];

/** O ícone da família do grupo; o testID diz qual saiu (pernas, corpo ou braço). */
function GroupIcon({ group, size, color }: { group?: MuscleGroup; size: number; color: string }) {
    const props = { size, color };
    if (group && LEGS.includes(group)) return <Footprints {...props} testID="exercise-group-icon-legs" />;
    if (!group || CORE.includes(group))
        return <PersonStanding {...props} testID="exercise-group-icon-body" />;
    return <BicepsFlexed {...props} testID="exercise-group-icon-arms" />;
}

/** O endereço do GIF hospedado, na origem do training-service; link de fora (vídeo do personal) não é GIF. */
export function hostedGifUrl(
    mediaUrl: string | undefined,
    apiUrl: string = trainingApiUrl(),
): string | undefined {
    if (!mediaUrl || !HOSTED_GIF.test(mediaUrl)) return undefined;
    return `${new URL(apiUrl).origin}${mediaUrl}`;
}

/** Link de vídeo que o personal colou no exercício próprio: abre fora do app, como antes (ADR-010). */
export function videoUrl(mediaUrl: string | undefined): string | undefined {
    return mediaUrl?.startsWith('https://') ? mediaUrl : undefined;
}

/**
 * A mídia do exercício (DEV-0208): o GIF animado do catálogo, com o crédito que a licença pede, ou, sem GIF, o ícone
 * do grupo muscular nas cores da identidade. O GIF usa o `expo-image`, porque a `Image` do React Native não anima GIF
 * no Android. O tamanho vem de quem usa, até o do GIF.
 */
export function ExerciseMedia({ exercise, size = GIF_SIZE }: { exercise?: ClientExercise; size?: number }) {
    const styles = useStyles(makeStyles);
    const colors = useColors();
    const side = Math.min(size, GIF_SIZE);
    const gif = hostedGifUrl(exercise?.mediaUrl);
    const name = exercise?.name ?? 'exercício';

    if (gif) {
        const author = exercise?.attribution?.mediaAuthor;
        return (
            <View style={[styles.media, { width: side }]}>
                <Image
                    source={{ uri: gif }}
                    style={[styles.frame, { width: side, height: side }]}
                    contentFit="contain"
                    accessibilityLabel={`Execução de ${name}`}
                    testID="exercise-gif"
                />
                {author ? (
                    <Text variant="caption" color="textSecondary">
                        © {author}
                    </Text>
                ) : null}
            </View>
        );
    }

    const group = exercise?.muscleGroups?.[0];
    return (
        <View
            style={[styles.frame, styles.placeholder, { width: side, height: side }]}
            accessible
            accessibilityLabel={group ? `Sem vídeo; grupo: ${MUSCLE_LABELS[group]}` : 'Sem vídeo'}
            testID="exercise-placeholder"
        >
            <GroupIcon group={group} size={Math.round(side * 0.4)} color={colors.accent} />
            {group && side >= 96 ? (
                <Text variant="caption" color="onAccentSoft">
                    {MUSCLE_LABELS[group]}
                </Text>
            ) : null}
        </View>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        media: { gap: space[1] },
        frame: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface },
        placeholder: {
            backgroundColor: colors.accentSoft,
            alignItems: 'center',
            justifyContent: 'center',
            gap: space[1],
        },
    });
