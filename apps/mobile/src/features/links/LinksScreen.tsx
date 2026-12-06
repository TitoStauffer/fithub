import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ClientLink } from '../../lib/api';
import { Alert, Button, Card, EmptyState, Illustration, Screen, space, Text } from '../../ui';
import { BackButton } from '../../ui/Button';
import { messageOf } from '../profile/profileApi';
import { followUpNotice, formatDay, isoDay, type FollowUpNotice } from './followUp';
import { PROFESSIONAL_LABELS, type LinksApi } from './linksApi';
import { RegistrationBadge } from './RegistrationBadge';

/**
 * Vínculos do cliente (DEV-0042, FR-12): ativos e encerrados. Encerrar pede confirmação na própria tela e corta o
 * acesso do profissional na hora (BR-05). Cada vínculo ativo mostra até quando vai o acompanhamento (DEV-0226), avisa
 * de 7 dias antes até a data e explica o vencido: o profissional não vê mais os dados e ainda pode renovar por 30 dias.
 */
export function LinksScreen({ api, onDone, now }: { api: LinksApi; onDone: () => void; now?: Date }) {
    const [links, setLinks] = useState<ClientLink[]>();
    const [error, setError] = useState<string>();
    const [confirming, setConfirming] = useState<string>();
    const [ending, setEnding] = useState(false);
    const inFlight = useRef(false);

    const [version, setVersion] = useState(0);
    const today = isoDay(now ?? new Date());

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
                    <RegistrationBadge verified={link.professionalRegistrationVerified} />
                    <Text color="textSecondary">
                        {PROFESSIONAL_LABELS[link.professionalType ?? ''] ?? ''} ·{' '}
                        {link.status !== 'ACTIVE' ? 'Encerrado' : link.expired ? 'Vencido' : 'Ativo'}
                    </Text>
                    {link.status === 'ACTIVE' && link.followUpUntil ? (
                        <FollowUp
                            name={link.professionalName ?? 'O profissional'}
                            until={link.followUpUntil}
                            notice={followUpNotice(link.followUpUntil, link.expired ?? false, today)}
                        />
                    ) : null}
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

function FollowUp({ name, until, notice }: { name: string; until: string; notice: FollowUpNotice }) {
    if (notice.kind === 'expired') {
        return (
            <Alert>
                {`O acompanhamento com ${name} venceu em ${formatDay(until)}. ${name} não vê mais os seus dados. `}
                {`Ainda dá para renovar até ${formatDay(notice.lastRenewalDay)}: combine com ${name}. `}
                Depois disso, o vínculo se encerra.
            </Alert>
        );
    }
    if (notice.kind === 'ending') {
        const when =
            notice.days === 0
                ? 'termina hoje'
                : notice.days === 1
                  ? 'termina amanhã'
                  : `termina em ${notice.days} dias`;
        return (
            <Text variant="bodyStrong" color="accentText">
                {`O acompanhamento com ${name} ${when} (${formatDay(until)}). Para continuar, combine a renovação com ${name}.`}
            </Text>
        );
    }
    return <Text color="textSecondary">Acompanhamento até {formatDay(until)}</Text>;
}

const styles = StyleSheet.create({ confirm: { gap: space[2] } });
