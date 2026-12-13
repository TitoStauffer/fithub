import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ClientExercise } from '../../lib/api';
import { Button, type ColorRoles, space, Text, useStyles } from '../../ui';
import { pressedOpacity, screenMargin } from '../../ui/theme';
import { ExerciseMedia, GIF_SIZE } from './ExerciseMedia';
import type { ExerciseInstructions } from './workoutsApi';

/** O tamanho do GIF no topo do exercício: compacto, para a série da vez caber na tela (DEV-0340). */
export const COMPACT_MEDIA_SIZE = 120;

/** Onde fica no aparelho a escolha de recolher a imagem do exercício. Não é segredo; o cofre já é dependência. */
const STORAGE_KEY = 'fithub.workout.media-collapsed';

/** Guarda e lê se a imagem do exercício fica recolhida; injetável nos testes. */
export interface MediaPreferenceStore {
    read(): Promise<string | null>;
    write(collapsed: boolean): Promise<void>;
}

// Funções assíncronas: se o cofre faltar (Jest, aparelho sem suporte), a falha vira promessa recusada e a imagem aparece.
export const secureMediaPreferenceStore: MediaPreferenceStore = {
    read: async () => SecureStore.getItemAsync(STORAGE_KEY),
    write: async (collapsed) => SecureStore.setItemAsync(STORAGE_KEY, collapsed ? '1' : '0'),
};

/**
 * Se a imagem do exercício está recolhida, lembrado no aparelho entre os treinos (DEV-0340). Como no tema, o toque
 * feito antes de a leitura terminar vence o que estava guardado.
 */
export function useMediaCollapsed(store: MediaPreferenceStore = secureMediaPreferenceStore) {
    const [collapsed, setCollapsed] = useState(false);
    const chosen = useRef(false);

    useEffect(() => {
        let active = true;
        store.read().then(
            (saved) => {
                if (active && !chosen.current) setCollapsed(saved === '1');
            },
            () => undefined,
        );
        return () => {
            active = false;
        };
    }, [store]);

    const toggle = useCallback(() => {
        chosen.current = true;
        const next = !collapsed;
        setCollapsed(next);
        void store.write(next).catch(() => undefined);
    }, [collapsed, store]);

    return { collapsed, toggle };
}

type Instructions =
    | { state: 'loading' }
    | { state: 'loaded'; text: string | null }
    | { state: 'unavailable' }
    | { state: 'failed' };

/**
 * A mídia do exercício na sessão (DEV-0340): o GIF compacto (ou o ícone do grupo) no topo, com o crédito; um toque abre
 * a tela cheia com a mídia no tamanho dela e as instruções do catálogo. "Recolher imagem" esconde a mídia e a escolha
 * fica lembrada.
 */
export function SessionMedia({
    exercise,
    collapsed,
    onToggle,
    loadInstructions,
}: {
    exercise?: ClientExercise;
    collapsed: boolean;
    onToggle: () => void;
    loadInstructions?: (exerciseId: string) => Promise<ExerciseInstructions>;
}) {
    const styles = useStyles(makeStyles);
    const [open, setOpen] = useState(false);
    const [instructions, setInstructions] = useState<Record<string, Instructions>>({});
    const name = exercise?.name ?? 'exercício';
    const id = exercise?.id;

    const show = () => {
        setOpen(true);
        if (!id || !loadInstructions || instructions[id]?.state === 'loaded') return;
        setInstructions((all) => ({ ...all, [id]: { state: 'loading' } }));
        loadInstructions(id).then(
            (found) =>
                setInstructions((all) => ({
                    ...all,
                    [id]: found.available ? { state: 'loaded', text: found.text } : { state: 'unavailable' },
                })),
            () => setInstructions((all) => ({ ...all, [id]: { state: 'failed' } })),
        );
    };

    const loaded = id ? instructions[id] : undefined;

    return (
        <View style={styles.media}>
            {collapsed ? null : (
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Ampliar ${name} e ver as instruções`}
                    onPress={show}
                    style={({ pressed }) => (pressed ? styles.pressed : null)}
                >
                    <ExerciseMedia exercise={exercise} size={COMPACT_MEDIA_SIZE} />
                </Pressable>
            )}
            <Button variant="quiet" onPress={onToggle}>
                {collapsed ? 'Mostrar imagem' : 'Recolher imagem'}
            </Button>
            <Modal
                visible={open}
                animationType="slide"
                presentationStyle="fullScreen"
                onRequestClose={() => setOpen(false)}
            >
                <FullMedia exercise={exercise} instructions={loaded} onClose={() => setOpen(false)} />
            </Modal>
        </View>
    );
}

function FullMedia({
    exercise,
    instructions,
    onClose,
}: {
    exercise?: ClientExercise;
    instructions: Instructions | undefined;
    onClose: () => void;
}) {
    const styles = useStyles(makeStyles);
    const insets = useSafeAreaInsets();
    return (
        <ScrollView
            style={styles.full}
            contentContainerStyle={[
                styles.fullContent,
                { paddingTop: insets.top + space[4], paddingBottom: insets.bottom + space[8] },
            ]}
        >
            <Text variant="title" accessibilityRole="header">
                {exercise?.name}
            </Text>
            <View style={styles.fullMedia}>
                {/* O GIF fica no tamanho dele, sem esticar (ADR-018). */}
                <ExerciseMedia exercise={exercise} size={GIF_SIZE} />
            </View>
            <InstructionsText instructions={instructions} />
            <Button variant="primary" onPress={onClose}>
                Fechar
            </Button>
        </ScrollView>
    );
}

function InstructionsText({ instructions }: { instructions: Instructions | undefined }) {
    if (!instructions) return null;
    if (instructions.state === 'loading') {
        return (
            <Text accessibilityLiveRegion="polite" color="textSecondary">
                Carregando as instruções…
            </Text>
        );
    }
    if (instructions.state === 'failed') {
        return <Text color="textSecondary">Não deu para carregar as instruções agora.</Text>;
    }
    // Sem acesso ao exercício (o próprio do personal, BR-13), a tela não afirma que faltam instruções.
    if (instructions.state === 'unavailable') {
        return <Text color="textSecondary">As instruções deste exercício não estão disponíveis aqui.</Text>;
    }
    return instructions.text ? (
        <Text>{instructions.text}</Text>
    ) : (
        <Text color="textSecondary">Este exercício não tem instruções escritas.</Text>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        media: { alignItems: 'center', gap: space[1] },
        pressed: { opacity: pressedOpacity },
        full: { flex: 1, backgroundColor: colors.background },
        fullContent: { gap: space[4], paddingHorizontal: screenMargin.mobile },
        fullMedia: { alignItems: 'center' },
    });
