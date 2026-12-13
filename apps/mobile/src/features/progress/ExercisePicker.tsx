import X from 'lucide-react-native/icons/x';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';

import type { TrainingProgress } from '../../lib/api';
import { type ColorRoles, Field, iconSize, radius, space, Text, useColors, useStyles } from '../../ui';
import { searchKey } from '../workouts/RecordsScreen';
import { formatDate } from '../workouts/workoutsApi';

type ExerciseProgress = NonNullable<TrainingProgress['exercises']>[number];

function lastDate(exercise: ExerciseProgress): string {
    return (exercise.points ?? []).reduce(
        (latest, point) => ((point.date ?? '') > latest ? (point.date ?? '') : latest),
        '',
    );
}

/**
 * Os mais treinados primeiro (DEV-0254): mais treinos no período, depois o treinado mais recente, depois o nome. Cada
 * ponto da evolução é um treino com o exercício.
 */
export function rankExercises(exercises: ExerciseProgress[]): ExerciseProgress[] {
    return [...exercises].sort(
        (a, b) =>
            (b.points ?? []).length - (a.points ?? []).length ||
            lastDate(b).localeCompare(lastDate(a)) ||
            (a.name ?? '').localeCompare(b.name ?? ''),
    );
}

/** "14 treinos · último em 02/12/2026". */
export function exerciseDetail(exercise: ExerciseProgress): string {
    const count = (exercise.points ?? []).length;
    return `${count === 1 ? '1 treino' : `${count} treinos`} · último em ${formatDate(lastDate(exercise))}`;
}

/**
 * Escolha do exercício na Evolução › Treino (DEV-0254): um botão com o exercício atual abre a folha "Escolher
 * exercício", com a busca pelo nome (sem acento nem maiúscula) e a lista dos mais treinados primeiro. Recebe a lista
 * já ordenada por {@link rankExercises}.
 */
export function ExercisePicker({
    exercises,
    selected,
    onSelect,
}: {
    exercises: ExerciseProgress[];
    selected: ExerciseProgress;
    onSelect: (exerciseId: string) => void;
}) {
    const styles = useStyles(makeStyles);
    const colors = useColors();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');

    const key = searchKey(query);
    const shown = key ? exercises.filter((each) => searchKey(each.name ?? '').includes(key)) : exercises;
    const close = () => {
        setOpen(false);
        setQuery('');
    };

    return (
        <>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Exercício: ${selected.name ?? ''}`}
                accessibilityHint="Abre a busca para trocar o exercício"
                onPress={() => setOpen(true)}
                style={styles.current}
            >
                <Text variant="secondary" color="textSecondary">
                    Exercício
                </Text>
                <Text variant="bodyStrong">{selected.name}</Text>
                <Text variant="secondary" color="accent">
                    Trocar exercício
                </Text>
            </Pressable>
            <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
                <View style={styles.sheet} accessibilityViewIsModal>
                    <View style={styles.header}>
                        <Text accessibilityRole="header" variant="subtitle">
                            Escolher exercício
                        </Text>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Fechar"
                            onPress={close}
                            style={styles.close}
                        >
                            <X size={iconSize.regular} color={colors.text} />
                        </Pressable>
                    </View>
                    <Field
                        label="Buscar exercício"
                        value={query}
                        onChangeText={setQuery}
                        autoCorrect={false}
                        returnKeyType="search"
                    />
                    <Text variant="secondary" color="textSecondary" style={styles.section}>
                        {key ? 'Resultados' : 'Mais treinados'}
                    </Text>
                    {shown.length === 0 ? (
                        <Text accessibilityLiveRegion="polite">Nenhum exercício com esse nome.</Text>
                    ) : null}
                    <FlatList
                        // Rolagem só quando a lista passa da altura (DEV-0339), sem o quique da lista curta no iPhone.
                        alwaysBounceVertical={false}
                        testID="exercise-options"
                        data={shown}
                        keyExtractor={(item) => item.exerciseId ?? item.name ?? ''}
                        keyboardShouldPersistTaps="handled"
                        renderItem={({ item }) => (
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`${item.name ?? ''}, ${exerciseDetail(item)}`}
                                accessibilityState={{ selected: item.exerciseId === selected.exerciseId }}
                                onPress={() => {
                                    onSelect(item.exerciseId ?? '');
                                    close();
                                }}
                                style={styles.option}
                            >
                                <Text
                                    variant={item.exerciseId === selected.exerciseId ? 'bodyStrong' : 'body'}
                                >
                                    {item.name}
                                </Text>
                                <Text variant="secondary" color="textSecondary">
                                    {exerciseDetail(item)}
                                </Text>
                            </Pressable>
                        )}
                    />
                </View>
            </Modal>
        </>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        current: {
            gap: space[1],
            padding: space[3],
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.controlBorder,
            backgroundColor: colors.surface,
        },
        sheet: { flex: 1, backgroundColor: colors.surface, padding: space[5], gap: space[3] },
        header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
        close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
        section: { textTransform: 'uppercase', letterSpacing: 0.5 },
        option: {
            minHeight: 56,
            paddingVertical: space[2],
            justifyContent: 'center',
            borderBottomWidth: 1,
            borderBottomColor: colors.divider,
        },
    });
