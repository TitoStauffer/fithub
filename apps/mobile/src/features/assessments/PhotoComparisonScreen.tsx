import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import type { Assessment, Photo, PhotoPose } from '../../lib/api';
import { Alert, Button, Choices, EmptyState, radius, Screen, space, Text } from '../../ui';
import { messageOf } from '../profile/profileApi';
import type { AssessmentApi } from './assessmentApi';

const POSES: { value: PhotoPose; label: string }[] = [
    { value: 'FRONT', label: 'Frente' },
    { value: 'SIDE', label: 'Lado' },
    { value: 'BACK', label: 'Costas' },
];

function dateOf(assessment: Assessment | undefined): string {
    if (!assessment?.measuredOn) return '';
    const [year, month, day] = assessment.measuredOn.split('-');
    return `${day}/${month}/${year}`;
}

/**
 * Comparativo das próprias fotos lado a lado entre duas avaliações (DEV-0051, FR-20). A URL de cada foto é pedida
 * na hora de mostrar, e pedida de novo uma vez se não carregar (URL vencida).
 */
export function PhotoComparisonScreen({ api, onDone }: { api: AssessmentApi; onDone: () => void }) {
    const [assessments, setAssessments] = useState<Assessment[]>();
    const [loadError, setLoadError] = useState<string>();
    const [first, setFirst] = useState<string>();
    const [second, setSecond] = useState<string>();
    const [pose, setPose] = useState<PhotoPose>('FRONT');

    useEffect(() => {
        let active = true;
        api.list().then(
            (found) => active && setAssessments(found),
            (error) => active && setLoadError(messageOf(error)),
        );
        return () => {
            active = false;
        };
    }, [api]);

    if (loadError) {
        return (
            <Screen title="Comparar fotos">
                <Alert>{loadError}</Alert>
                <Button variant="quiet" onPress={onDone}>
                    Voltar
                </Button>
            </Screen>
        );
    }
    if (!assessments) {
        return (
            <Screen>
                <Text accessibilityLiveRegion="polite" color="textSecondary">
                    Carregando suas avaliações…
                </Text>
            </Screen>
        );
    }
    if (assessments.length < 2) {
        return (
            <Screen title="Comparar fotos">
                <EmptyState
                    title="Para comparar, você precisa de pelo menos duas avaliações."
                    message="Cada avaliação online com fotos entra aqui."
                />
                <Button variant="quiet" onPress={onDone}>
                    Voltar
                </Button>
            </Screen>
        );
    }

    const options = assessments.map((assessment) => ({
        value: assessment.id ?? '',
        label: dateOf(assessment),
    }));
    return (
        <Screen title="Comparar fotos">
            <Choices
                label="Primeira data"
                options={options}
                selected={first ? [first] : []}
                onToggle={(value) => setFirst(value)}
            />
            <Choices
                label="Segunda data"
                options={options}
                selected={second ? [second] : []}
                onToggle={(value) => setSecond(value)}
            />
            <Choices label="Pose" options={POSES} selected={[pose]} onToggle={(value) => setPose(value)} />
            <View style={styles.sides}>
                {[first, second].map((assessmentId, index) =>
                    assessmentId ? (
                        <Side
                            key={`${index}-${assessmentId}-${pose}`}
                            api={api}
                            assessment={assessments.find((item) => item.id === assessmentId)}
                            pose={pose}
                        />
                    ) : (
                        <Text key={index} color="textSecondary" style={styles.side}>
                            Escolha a {index === 0 ? 'primeira' : 'segunda'} data.
                        </Text>
                    ),
                )}
            </View>
            <Button variant="quiet" onPress={onDone}>
                Voltar
            </Button>
        </Screen>
    );
}

function Side({ api, assessment, pose }: { api: AssessmentApi; assessment?: Assessment; pose: PhotoPose }) {
    const [photo, setPhoto] = useState<Photo | null>();
    const [error, setError] = useState<string>();
    const [attempt, setAttempt] = useState(0);
    const [broken, setBroken] = useState(false);
    const assessmentId = assessment?.id ?? '';
    const label = POSES.find((item) => item.value === pose)?.label.toLowerCase() ?? '';

    useEffect(() => {
        let active = true;
        api.photos(assessmentId).then(
            (found) => active && setPhoto(found.find((item) => item.pose === pose) ?? null),
            (failure) => active && setError(messageOf(failure)),
        );
        return () => {
            active = false;
        };
    }, [api, assessmentId, pose, attempt]);

    return (
        <View style={styles.side}>
            <Text variant="bodyStrong">{dateOf(assessment)}</Text>
            {error ? <Alert>{error}</Alert> : null}
            {!error && photo === undefined ? <Text color="textSecondary">Carregando a foto…</Text> : null}
            {photo === null ? <Text color="textSecondary">Sem foto de {label} nesta avaliação.</Text> : null}
            {photo?.url && broken ? <Alert>Não foi possível carregar a foto.</Alert> : null}
            {photo?.url && !broken ? (
                <Image
                    accessibilityLabel={`Foto de ${label} em ${dateOf(assessment)}`}
                    source={{ uri: photo.url }}
                    style={styles.photo}
                    resizeMode="contain"
                    onError={() => {
                        // URL vencida: pede uma nova uma vez; se a nova também falhar, avisa.
                        if (attempt > 0) setBroken(true);
                        else setAttempt(1);
                    }}
                />
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    sides: { flexDirection: 'row', gap: space[2] },
    side: { flex: 1, gap: space[1] },
    // Foto em pé (3 por 4), com o canto do cartão.
    photo: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius.lg },
});
