import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createExpoAuthGateway } from './src/features/auth/expoAuthGateway';
import { secureTokenStore } from './src/features/auth/secureTokenStore';
import { createSession, type Session } from './src/features/auth/session';
import { SessionProvider, useSession } from './src/features/auth/SessionProvider';
import { SignInScreen } from './src/features/auth/SignInScreen';
import { ClientArea } from './src/features/profile/ClientArea';
import { ServiceStatus } from './src/features/status/ServiceStatus';
import { Alert, Button, FontGate, Screen, ScreenFooter, Text } from './src/ui';

// Uma sessão por app: é ela que guarda o access token em memória.
const appSession = createSession(createExpoAuthGateway(), secureTokenStore);

/**
 * App do cliente: tela de entrada sem sessão e a área do cliente com sessão (DEV-0028, DEV-0041), na área segura do
 * aparelho e com a Plus Jakarta Sans já carregada (DEV-0195).
 */
export default function App({ session = appSession }: { session?: Session }) {
    return (
        <SafeAreaProvider>
            <FontGate>
                <SessionProvider session={session}>
                    <Content />
                    <StatusBar style="dark" />
                </SessionProvider>
            </FontGate>
        </SafeAreaProvider>
    );
}

function Content() {
    const { status, session } = useSession();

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

    if (status === 'signedOut') return <SignInScreen />;

    // Até as abas (DEV-0196), o status do serviço e "Sair" ficam no fim de toda tela da área do cliente.
    return (
        <ScreenFooter
            value={
                <>
                    <ServiceStatus />
                    <Button variant="quiet" onPress={() => void session.signOut()}>
                        Sair
                    </Button>
                </>
            }
        >
            <ClientArea />
        </ScreenFooter>
    );
}
