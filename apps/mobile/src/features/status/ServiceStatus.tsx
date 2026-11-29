import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, space, Text } from '../../ui';
import { fetchClientHealth } from './clientHealth';

type Status = 'checking' | 'available' | 'unavailable';

type ServiceStatusProps = {
    /** Injetável nos testes; o padrão consulta o client-service. */
    checkHealth?: () => Promise<boolean>;
};

const MESSAGES: Record<Exclude<Status, 'available'>, string> = {
    checking: 'Verificando o serviço…',
    unavailable: 'Não foi possível falar com o FitHub agora. Confira a conexão e tente de novo.',
};

/**
 * Avisa quando a API do cliente não responde, com a ação de tentar de novo. Enquanto o FitHub responde, não aparece:
 * estado técnico só vai para a frente do cliente quando atrapalha (DEV-0196, guia de identidade visual).
 */
export function ServiceStatus({ checkHealth = fetchClientHealth }: ServiceStatusProps) {
    const [status, setStatus] = useState<Status>('checking');
    const [attempt, setAttempt] = useState(0);
    // Depois de uma falha, a nova verificação aparece; antes dela, a tela não mostra nada.
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        // O estado só muda quando a resposta chega, e nunca depois de a tela sair.
        let active = true;
        checkHealth().then(
            (available) => {
                if (!active) return;
                setStatus(available ? 'available' : 'unavailable');
                setFailed(!available);
            },
            () => {
                if (!active) return;
                setStatus('unavailable');
                setFailed(true);
            },
        );
        return () => {
            active = false;
        };
    }, [checkHealth, attempt]);

    const retry = () => {
        setStatus('checking');
        setAttempt((current) => current + 1);
    };

    if (status === 'available' || (status === 'checking' && !failed)) return null;

    return (
        <View style={styles.row}>
            <Text
                accessibilityRole="text"
                accessibilityLiveRegion="polite"
                variant="secondary"
                color={status === 'unavailable' ? 'danger' : 'textSecondary'}
                style={styles.center}
            >
                {MESSAGES[status]}
            </Text>
            {status === 'unavailable' && <Button onPress={retry}>Tentar de novo</Button>}
        </View>
    );
}

const styles = StyleSheet.create({
    row: { alignItems: 'center', gap: space[2], alignSelf: 'stretch' },
    center: { textAlign: 'center' },
});
