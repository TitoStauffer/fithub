import { useState } from 'react';

import { Alert, Button, Screen, Text } from '../../ui';
import { useSession } from './SessionProvider';

/** Tela de entrada (DEV-0028): abre o login do Keycloak no navegador do sistema. */
export function SignInScreen() {
    const { session } = useSession();
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);

    const signIn = () => {
        setBusy(true);
        setFailed(false);
        session
            .signIn()
            .catch(() => setFailed(true))
            .finally(() => setBusy(false));
    };

    return (
        <Screen title="FitHub">
            <Text color="textSecondary">Entre para ver seus treinos, refeições e avaliações.</Text>
            {failed && <Alert>Não foi possível entrar. Tente de novo.</Alert>}
            <Button variant="primary" disabled={busy} onPress={signIn}>
                {busy ? 'Abrindo o login…' : 'Entrar'}
            </Button>
        </Screen>
    );
}
