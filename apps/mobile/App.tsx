import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createExpoAuthGateway } from './src/features/auth/expoAuthGateway';
import { secureTokenStore } from './src/features/auth/secureTokenStore';
import { createSession, type Session } from './src/features/auth/session';
import { SessionProvider, useSession } from './src/features/auth/SessionProvider';
import { SignInScreen } from './src/features/auth/SignInScreen';
import { ClientArea } from './src/features/profile/ClientArea';
import { ServiceStatus } from './src/features/status/ServiceStatus';
import { Alert, Button, FontGate, Screen, statusBarStyleFor, Text, ThemeProvider, useTheme } from './src/ui';

// Uma sessão por app: é ela que guarda o access token em memória.
const appSession = createSession(createExpoAuthGateway(), secureTokenStore);

/**
 * App do cliente: tela de entrada sem sessão e a área do cliente com sessão (DEV-0028, DEV-0041), na área segura do
 * aparelho, com a Plus Jakarta Sans já carregada (DEV-0195) e o tema escolhido pela pessoa (DEV-0219).
 */
export default function App({ session = appSession }: { session?: Session }) {
    return (
        <SafeAreaProvider>
            <ThemeProvider>
                <FontGate>
                    <SessionProvider session={session}>
                        <Content />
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

    // Nas abas (DEV-0196), o "Sair" fica no Perfil e o status do serviço só aparece quando o FitHub não responde.
    return <ClientArea statusBanner={<ServiceStatus />} onSignOut={() => void session.signOut()} />;
}
