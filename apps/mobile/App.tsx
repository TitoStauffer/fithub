import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Modal } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createExpoAuthGateway } from './src/features/auth/expoAuthGateway';
import { secureTokenStore } from './src/features/auth/secureTokenStore';
import { createSession, type Session } from './src/features/auth/session';
import { SessionProvider, useSession } from './src/features/auth/SessionProvider';
import { SignInScreen } from './src/features/auth/SignInScreen';
import { useHealthRationaleLink } from './src/features/health/healthRationale';
import { HealthRationaleScreen } from './src/features/health/HealthRationaleScreen';
import { usePendingInvitationToken, type LinkSource } from './src/features/links/invitationLink';
import { ClientArea } from './src/features/profile/ClientArea';
import { ServiceStatus } from './src/features/status/ServiceStatus';
import { Alert, Button, FontGate, Screen, statusBarStyleFor, Text, ThemeProvider, useTheme } from './src/ui';

// Uma sessão por app: é ela que guarda o access token em memória.
const appSession = createSession(createExpoAuthGateway(), secureTokenStore);

/**
 * App do cliente: tela de entrada sem sessão e a área do cliente com sessão (DEV-0028, DEV-0041), na área segura do
 * aparelho, com a Plus Jakarta Sans já carregada (DEV-0195) e o tema escolhido pela pessoa (DEV-0219).
 */
export default function App({
    session = appSession,
    linkSource,
}: {
    session?: Session;
    linkSource?: LinkSource;
}) {
    return (
        <SafeAreaProvider>
            <ThemeProvider>
                <FontGate>
                    <SessionProvider session={session}>
                        <Content linkSource={linkSource} />
                        <ThemedStatusBar />
                    </SessionProvider>
                </FontGate>
            </ThemeProvider>
        </SafeAreaProvider>
    );
}

/** A barra de status acompanha o tema (DEV-0219): texto escuro no claro e claro no escuro. */
function ThemedStatusBar() {
    const { scheme } = useTheme();
    return <StatusBar style={statusBarStyleFor(scheme)} />;
}

/**
 * A justificativa do Health Connect (DEV-0351) abre por cima do app, com ou sem sessão e sem esperar por ela. O app
 * continua montado embaixo: ao voltar, a pessoa está onde estava (por exemplo, conectando o app de saúde).
 */
function Content({ linkSource }: { linkSource?: LinkSource }) {
    const [showHealthRationale, closeHealthRationale] = useHealthRationaleLink(linkSource);
    return (
        <>
            <Main linkSource={linkSource} />
            <Modal
                visible={showHealthRationale}
                animationType="slide"
                statusBarTranslucent
                navigationBarTranslucent
                onRequestClose={closeHealthRationale}
            >
                <HealthRationaleScreen onClose={closeHealthRationale} />
            </Modal>
        </>
    );
}

/**
 * O link de convite é lido aqui, com ou sem sessão (DEV-0229): o que chega na tela de entrada mostra o convite e, depois
 * do cadastro, vai para a área do cliente, que abre o aceite depois do perfil.
 */
function Main({ linkSource }: { linkSource?: LinkSource }) {
    const { status, session } = useSession();
    const [invitationToken, clearInvitation] = usePendingInvitationToken(linkSource);

    // A área do cliente guarda o token ao abrir; daqui ele sai, para não voltar a aparecer depois de sair da conta.
    useEffect(() => {
        if (status === 'signedIn' && invitationToken) clearInvitation();
    }, [status, invitationToken, clearInvitation]);

    if (status === 'loading') {
        return (
            <Screen title="FitHub">
                <Text accessibilityLiveRegion="polite" color="textSecondary">
                    Carregando…
                </Text>
            </Screen>
        );
    }

    if (status === 'unavailable') {
        return (
            <Screen title="FitHub">
                <Alert>Não foi possível falar com o FitHub. Confira a conexão.</Alert>
                <Button variant="primary" onPress={() => void session.restore()}>
                    Tentar de novo
                </Button>
            </Screen>
        );
    }

    if (status === 'signedOut') return <SignInScreen invitationToken={invitationToken} />;

    // Nas abas (DEV-0196), o "Sair" fica no Perfil e o status do serviço só aparece quando o FitHub não responde.
    return (
        <ClientArea
            pendingInvitationToken={invitationToken}
            statusBanner={<ServiceStatus />}
            onSignOut={() => void session.signOut()}
        />
    );
}
