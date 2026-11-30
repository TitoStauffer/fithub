import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ClientLink } from '../../lib/api';
import { Alert, Button, Card, EmptyState, Illustration, Screen, space, Text } from '../../ui';
import { BackButton } from '../../ui/Button';
import { messageOf } from '../profile/profileApi';
import { PROFESSIONAL_LABELS, type LinksApi } from './linksApi';

/**
 * Vínculos do cliente (DEV-0042, FR-12): ativos e encerrados. Encerrar pede confirmação na própria tela e corta o
 * acesso do profissional na hora (BR-05).
 */
export function LinksScreen({ api, onDone }: { api: LinksApi; onDone: () => void }) {
    const [links, setLinks] = useState<ClientLink[]>();
    const [error, setError] = useState<string>();
    const [confirming, setConfirming] = useState<string>();
    const [ending, setEnding] = useState(false);
    const inFlight = useRef(false);

    const [version, setVersion] = useState(0);

    useEffect(() => {
        let active = true;
        api.list().then(
            (found) => active && setLinks(found),
            (failure: unknown) => active && setError(messageOf(failure)),
        );
        return () => {
            active = false;
        };
    }, [api, version]);

    const load = () => {
        setError(undefined);
        setVersion((current) => current + 1);
    };

    const end = async (linkId: string) => {
        if (inFlight.current) return;
        inFlight.current = true;
        setEnding(true);
        try {
            await api.end(linkId);
            setConfirming(undefined);
            load();
        } catch (failure) {
            setError(messageOf(failure));
        } finally {
            inFlight.current = false;
            setEnding(false);
        }
    };

    if (!links) {
        return (
            <Screen>
                {error ? (
                    <Alert>{error}</Alert>
                ) : (
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Carregando…
                    </Text>
                )}
                {error ? <Button onPress={load}>Tentar de novo</Button> : null}
                <BackButton onPress={onDone} />
            </Screen>
        );
    }

    return (
        <Screen title="Meus vínculos">
            {links.length === 0 ? (
                <EmptyState
                    illustration={<Illustration name="links" />}
                    title="Você ainda não tem vínculos."
                    message="Quando você aceitar o convite de um profissional, ele aparece aqui."
                />
            ) : null}
            {links.map((link) => (
                <Card key={link.id}>
                    <Text variant="subtitle">{link.professionalName}</Text>
                    <Text color="textSecondary">
                        {PROFESSIONAL_LABELS[link.professionalType ?? ''] ?? ''} ·{' '}
                        {link.status === 'ACTIVE' ? 'Ativo' : 'Encerrado'}
                    </Text>
                    {link.status === 'ACTIVE' && confirming !== link.id ? (
                        <Button onPress={() => setConfirming(link.id)}>
                            Encerrar vínculo com {link.professionalName}
                        </Button>
                    ) : null}
                    {confirming === link.id ? (
                        <View style={styles.confirm}>
                            <Text>
                                {link.professionalName} vai perder o acesso aos seus dados na hora. Encerrar
                                mesmo?
                            </Text>
                            <Button
                                variant="destructive"
                                disabled={ending}
                                onPress={() => void end(link.id ?? '')}
                            >
                                Confirmar encerramento
                            </Button>
                            <Button variant="quiet" onPress={() => setConfirming(undefined)}>
                                Cancelar
                            </Button>
                        </View>
                    ) : null}
                </Card>
            ))}
            {error ? <Alert>{error}</Alert> : null}
            <BackButton onPress={onDone} />
        </Screen>
    );
}

const styles = StyleSheet.create({ confirm: { gap: space[2] } });
