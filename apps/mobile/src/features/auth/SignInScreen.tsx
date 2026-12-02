import Dumbbell from 'lucide-react-native/icons/dumbbell';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Alert, Button, Screen, Text } from '../../ui';
import { type ColorRoles, radius, space, useColors, useStyles } from '../../ui/theme';
import { useSession } from './SessionProvider';

type Action = 'signIn' | 'signUp';

const FAILURE: Record<Action, string> = {
    signIn: 'Não foi possível entrar. Tente de novo.',
    signUp: 'Não foi possível criar a conta. Tente de novo.',
};

/**
 * Tela de entrada (DEV-0028, visual aprovado na DEV-0248): quem não tem sessão cai aqui. "Entrar" abre o login do
 * Keycloak e "Criar conta" abre direto o cadastro, os dois no navegador do sistema; o formulário fica no Keycloak.
 */
export function SignInScreen() {
    const { session } = useSession();
    const styles = useStyles(makeStyles);
    const colors = useColors();
    const [busy, setBusy] = useState<Action>();
    const [failed, setFailed] = useState<Action>();

    const start = (action: Action) => {
        setBusy(action);
        setFailed(undefined);
        session[action]()
            .catch(() => setFailed(action))
            .finally(() => setBusy(undefined));
    };

    return (
        <Screen>
            <View style={styles.header}>
                <View style={styles.logo} accessible={false}>
                    <Dumbbell size={28} color={colors.onAccent} />
                </View>
                <Text variant="title" accessibilityRole="header">
                    Entrar no FitHub
                </Text>
                <Text color="textSecondary">
                    Seu treino, sua dieta e sua evolução, junto com quem te acompanha.
                </Text>
            </View>
            {failed && <Alert>{FAILURE[failed]}</Alert>}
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
        divider: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
        line: { flex: 1, height: 1, backgroundColor: colors.divider },
    });
