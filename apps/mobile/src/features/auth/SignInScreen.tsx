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
 * Tela de entrada (DEV-0028, visual aprovado na DEV-0248): quem não tem sessão cai aqui. "Entrar" abre o login do
 * Keycloak e "Criar conta" abre direto o cadastro, os dois no navegador do sistema; o formulário fica no Keycloak.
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
            <View style={styles.header}>
                <View style={styles.logo} accessible={false}>
                    <Dumbbell size={28} color={colors.onAccent} />
                </View>
                <Text variant="title" accessibilityRole="header">
                    {invited ? 'Você recebeu um convite' : 'Entrar no FitHub'}
                </Text>
                {!invited && (
                    <Text color="textSecondary">
                        Seu treino, sua dieta e sua evolução, junto com quem te acompanha.
                    </Text>
                )}
            </View>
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
                    <Text color="textSecondary">
                        {invited.email
                            ? 'Crie sua conta com esse e-mail para ver o convite e decidir se aceita. Nada é compartilhado antes do seu aceite.'
                            : 'Crie sua conta para ver o convite e decidir se aceita. Nada é compartilhado antes do seu aceite.'}
                    </Text>
                </>
            )}
            {failed && <Alert>{FAILURE[failed]}</Alert>}
            {invited ? (
                <>
                    <Button variant="primary" disabled={busy !== undefined} onPress={() => start('signUp')}>
                        {busy === 'signUp' ? 'Abrindo o cadastro…' : 'Criar conta'}
                    </Button>
                    <Button disabled={busy !== undefined} onPress={() => start('signIn')}>
                        {busy === 'signIn' ? 'Abrindo o login…' : 'Já tenho conta · Entrar'}
                    </Button>
                </>
            ) : (
                <>
                    <Button variant="primary" disabled={busy !== undefined} onPress={() => start('signIn')}>
                        {busy === 'signIn' ? 'Abrindo o login…' : 'Entrar'}
                    </Button>
                    <View style={styles.divider}>
                        <View style={styles.line} />
                        <Text variant="secondary" color="textSecondary">
                            ainda não tem conta?
                        </Text>
                        <View style={styles.line} />
                    </View>
                    <Button disabled={busy !== undefined} onPress={() => start('signUp')}>
                        {busy === 'signUp' ? 'Abrindo o cadastro…' : 'Criar conta'}
                    </Button>
                </>
            )}
        </Screen>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        header: { gap: space[2], marginTop: space[8] },
        logo: {
            width: 56,
            height: 56,
            borderRadius: radius.lg,
            backgroundColor: colors.accent,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: space[2],
        },
        invitation: { flexDirection: 'row', gap: space[3], alignItems: 'flex-start' },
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
        divider: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
        line: { flex: 1, height: 1, backgroundColor: colors.divider },
    });
