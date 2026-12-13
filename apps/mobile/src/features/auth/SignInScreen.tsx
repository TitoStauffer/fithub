import Dumbbell from 'lucide-react-native/icons/dumbbell';
import Mail from 'lucide-react-native/icons/mail';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiProblemError, lookupPublicInvitation, type InvitationPublicPreview } from '../../lib/api';
import { Alert, Button, Card, Screen, Text } from '../../ui';
import { type ColorRoles, iconSize, radius, space, useColors, useStyles } from '../../ui/theme';
import { PROFESSIONAL_LABELS } from '../links/linksApi';
import { useSession } from './SessionProvider';

type Action = 'signIn' | 'signUp';

const FAILURE: Record<Action, string> = {
    signIn: 'Não foi possível entrar. Tente de novo.',
    signUp: 'Não foi possível criar a conta. Tente de novo.',
};

/** O convite do link, como a consulta sem login o devolveu; `gone` quando ele não vale mais (410). */
type Invitation = InvitationPublicPreview | 'gone';

/** Iniciais do nome de quem convida, para o avatar do cartão. */
function initialsOf(name: string): string {
    const parts = name.trim().split(/\s+/);
    const first = parts[0]?.[0] ?? '';
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
    return (first + last).toUpperCase();
}

/**
 * Tela de entrada (DEV-0028; desde a DEV-0340, a opção A do Tito): o símbolo, o nome e a frase no centro da tela, e
 * embaixo "Entrar" como a ação principal e "Criar conta" como link. "Entrar" abre o login do Keycloak e "Criar conta"
 * abre direto o cadastro, os dois no navegador do sistema; a senha fica no Keycloak.
 *
 * Com o link de um convite (DEV-0229), a tela consulta o convite sem login e mostra quem convida; "Criar conta" abre o
 * cadastro com o e-mail do convite já preenchido. Convite vencido, usado ou cancelado vira um aviso, e convite não
 * encontrado (ou a consulta que falhou) deixa a tela como sempre.
 */
export function SignInScreen({
    invitationToken,
    lookup = lookupPublicInvitation,
}: {
    invitationToken?: string;
    lookup?: (token: string) => Promise<InvitationPublicPreview>;
}) {
    const { session } = useSession();
    const styles = useStyles(makeStyles);
    const colors = useColors();
    const [busy, setBusy] = useState<Action>();
    const [failed, setFailed] = useState<Action>();
    // A resposta fica com o token consultado: um link novo não mostra o convite do anterior.
    const [looked, setLooked] = useState<{ token: string; invitation: Invitation }>();
    const invitation = looked && looked.token === invitationToken ? looked.invitation : undefined;

    useEffect(() => {
        if (!invitationToken) return;
        let active = true;
        lookup(invitationToken).then(
            (found) => active && setLooked({ token: invitationToken, invitation: found }),
            (error) =>
                active &&
                error instanceof ApiProblemError &&
                error.status === 410 &&
                setLooked({ token: invitationToken, invitation: 'gone' }),
        );
        return () => {
            active = false;
        };
    }, [invitationToken, lookup]);

    const start = (action: Action) => {
        setBusy(action);
        setFailed(undefined);
        const email = invitation && invitation !== 'gone' ? (invitation.email ?? undefined) : undefined;
        (action === 'signUp' ? session.signUp(email) : session.signIn())
            .catch(() => setFailed(action))
            .finally(() => setBusy(undefined));
    };

    const invited = invitation && invitation !== 'gone' ? invitation : undefined;

    return (
        <Screen>
            <View style={styles.center}>
                <View style={styles.logo} accessible={false}>
                    <Dumbbell size={36} color={colors.onAccent} />
                </View>
                {invited ? (
                    <Text variant="title" accessibilityRole="header" style={styles.centered}>
                        Você recebeu um convite
                    </Text>
                ) : (
                    <>
                        <Text variant="display" accessibilityRole="header" style={styles.centered}>
                            FitHub
                        </Text>
                        <Text color="textSecondary" style={styles.centered}>
                            Seu treino, sua dieta e sua evolução, junto com quem te acompanha.
                        </Text>
                    </>
                )}
                {invitation === 'gone' && (
                    <Alert>Este convite não vale mais. Peça um novo ao profissional.</Alert>
                )}
                {invited && (
                    <>
                        <Card style={styles.invitation}>
                            <View style={styles.avatar} accessible={false}>
                                <Text variant="bodyStrong" color="onAccentSoft">
                                    {initialsOf(invited.professionalName ?? '')}
                                </Text>
                            </View>
                            <View style={styles.who}>
                                <Text variant="bodyStrong">{invited.professionalName}</Text>
                                <Text variant="secondary" color="textSecondary">
                                    {`${(invited.professionalType && PROFESSIONAL_LABELS[invited.professionalType]) || 'Profissional'} quer acompanhar você`}
                                </Text>
                                {invited.email && (
                                    <View style={styles.email}>
                                        <Mail size={iconSize.small} color={colors.textSecondary} />
                                        <Text variant="secondary" color="textSecondary">
                                            {`convite para ${invited.email}`}
                                        </Text>
                                    </View>
                                )}
                            </View>
                        </Card>
                        <Text color="textSecondary" style={styles.centered}>
                            {invited.email
                                ? 'Crie sua conta com esse e-mail para ver o convite e decidir se aceita. Nada é compartilhado antes do seu aceite.'
                                : 'Crie sua conta para ver o convite e decidir se aceita. Nada é compartilhado antes do seu aceite.'}
                        </Text>
                    </>
                )}
            </View>
            <View style={styles.actions}>
                {failed && <Alert>{FAILURE[failed]}</Alert>}
                {/* Uma ação principal: "Entrar"; com convite, "Criar conta". A outra fica como link. */}
                {invited ? (
                    <>
                        <Button
                            variant="primary"
                            disabled={busy !== undefined}
                            onPress={() => start('signUp')}
                        >
                            {busy === 'signUp' ? 'Abrindo o cadastro…' : 'Criar conta'}
                        </Button>
                        <Button variant="quiet" disabled={busy !== undefined} onPress={() => start('signIn')}>
                            {busy === 'signIn' ? 'Abrindo o login…' : 'Já tenho conta · Entrar'}
                        </Button>
                    </>
                ) : (
                    <>
                        <Button
                            variant="primary"
                            disabled={busy !== undefined}
                            onPress={() => start('signIn')}
                        >
                            {busy === 'signIn' ? 'Abrindo o login…' : 'Entrar'}
                        </Button>
                        <Button variant="quiet" disabled={busy !== undefined} onPress={() => start('signUp')}>
                            {busy === 'signUp' ? 'Abrindo o cadastro…' : 'Criar conta'}
                        </Button>
                    </>
                )}
            </View>
        </Screen>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        // A marca no centro da altura e as ações embaixo (opção A, escolhida pelo Tito em 12/12/2026, DEV-0340).
        center: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: space[3] },
        centered: { textAlign: 'center' },
        logo: {
            width: 72,
            height: 72,
            borderRadius: radius.lg,
            backgroundColor: colors.accent,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: space[2],
        },
        invitation: { flexDirection: 'row', gap: space[3], alignItems: 'flex-start', alignSelf: 'stretch' },
        avatar: {
            width: 44,
            height: 44,
            borderRadius: radius.full,
            backgroundColor: colors.accentSoft,
            alignItems: 'center',
            justifyContent: 'center',
        },
        who: { flex: 1, gap: space[1] },
        email: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
        actions: { gap: space[2] },
    });
