import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { Alert, Badge, Button, Card, Screen, Skeleton, space, Text } from '../../ui';
import type { HealthConnection, HealthPlatform } from './healthPlatform';
import { syncedAgo } from './healthSync';
import { useHealthSync } from './HealthSyncProvider';

/** O que o FitHub lê do app de saúde (PRD FR-66), na ordem da tela. */
const READ_ITEMS = [
    'Passos',
    'Distância',
    'Calorias ativas',
    'Sono, com a duração e as fases',
    'Atividades, com o tipo e a duração',
    'Frequência cardíaca, com a de repouso',
] as const;

/** A etiqueta de cada estado, além do texto. */
const STATE_LABELS: Record<HealthConnection, string> = {
    connected: 'Conectado',
    notConnected: 'Não conectado',
    denied: 'Permissão negada',
    unavailable: 'Indisponível no aparelho',
};

/**
 * Leitura de agora contra o estado da tela: o aparelho não diz se a leitura foi negada antes, só se está liberada. Uma
 * releitura sem permissão (ao voltar dos ajustes) não apaga o "negado" que a resposta ao pedido mostrou.
 */
function merge(shown: HealthConnection | undefined, read: HealthConnection): HealthConnection {
    return shown === 'denied' && read === 'notConnected' ? 'denied' : read;
}

/**
 * Conectar app de saúde (DEV-0321, FR-66): explica o que é lido e quem vê, pede a permissão de leitura ao Apple Saúde ou
 * ao Health Connect e mostra o estado (conectado, negado ou indisponível no aparelho). Negado leva aos ajustes. Ao voltar
 * dos ajustes, a tela relê o estado.
 *
 * Conectado, mostra a sincronização (DEV-0322): "Sincronizado há N min", o erro em linguagem simples e o "Atualizar".
 * A primeira conexão já sincroniza os últimos 30 dias.
 *
 * Fica atrás das áreas em construção (`showPreviewFeatures`) até o painel de saúde (DEV-0324) e o termo revisado.
 */
export function ConnectHealthScreen({
    platform,
    onOpenConsents,
}: {
    platform: HealthPlatform;
    /** "Quem vê seus dados de saúde" (DEV-0337). */
    onOpenConsents: () => void;
}) {
    const [state, setState] = useState<HealthConnection>();
    const [error, setError] = useState<string>();
    const [busy, setBusy] = useState(false);
    const sync = useHealthSync();
    const requesting = useRef(false);
    // Conta as leituras e os pedidos: só a leitura mais recente muda o estado (aprendizado
    // leitura-assincrona-nao-vence-a-escolha).
    const latest = useRef(0);

    const refresh = useCallback(async () => {
        // Com o pedido aberto, a resposta dele decide o estado: a volta ao app no meio do pedido não relê.
        if (requesting.current) return;
        const ticket = ++latest.current;
        const read = await platform.status();
        // Uma leitura que começou antes de um pedido (ou de outra leitura) chega velha e é descartada.
        if (ticket === latest.current) setState((shown) => merge(shown, read));
    }, [platform]);

    useEffect(() => {
        void refresh();
        // Volta dos ajustes do aparelho (ou do pedido do Android): relê o estado.
        const subscription = AppState.addEventListener('change', (next) => {
            if (next === 'active') void refresh();
        });
        return () => subscription.remove();
    }, [refresh]);

    // Um pedido por vez: o botão fica desabilitado enquanto o pedido está aberto.
    const connect = async () => {
        requesting.current = true;
        latest.current += 1;
        setBusy(true);
        setError(undefined);
        try {
            const answer = await platform.requestPermission();
            setState(answer);
            // A primeira conexão sincroniza na hora, sem esperar a próxima abertura do app.
            if (answer === 'connected') void sync?.refresh();
        } catch {
            setError('Não deu para pedir a permissão agora. Tente de novo.');
        } finally {
            requesting.current = false;
            setBusy(false);
        }
    };

    const openSettings = () => {
        setError(undefined);
        platform
            .openSettings()
            .catch(() => setError('Não deu para abrir os ajustes. Abra pelo próprio aparelho.'));
    };

    return (
        <Screen title="Conectar app de saúde">
            <Card>
                <Text variant="subtitle" accessibilityRole="header">
                    O que o FitHub lê
                </Text>
                <Text>Do {platform.name}, só para leitura:</Text>
                <View accessibilityRole="list">
                    {READ_ITEMS.map((item) => (
                        <Text key={item}>• {item}</Text>
                    ))}
                </View>
                <Text variant="secondary" color="textSecondary">
                    O FitHub nunca escreve no {platform.name} e guarda só o total de cada dia.
                </Text>
            </Card>
            <Card>
                <Text variant="subtitle" accessibilityRole="header">
                    Quem vê
                </Text>
                <Text>
                    Você vê todos os seus dados. Seu personal ou sua nutricionista só vê se você aceitar, um
                    profissional de cada vez, e você muda isso quando quiser.
                </Text>
                <Button onPress={onOpenConsents}>Escolher quem vê</Button>
            </Card>
            <Card>
                <Text variant="subtitle" accessibilityRole="header">
                    Conexão
                </Text>
                {state === undefined ? (
                    <Skeleton lines={2} />
                ) : (
                    <>
                        <View style={styles.badge}>
                            <Badge tone={state === 'connected' ? 'accent' : 'neutral'}>
                                {STATE_LABELS[state]}
                            </Badge>
                        </View>
                        <ConnectionBody
                            state={state}
                            name={platform.name}
                            reportsDenial={platform.reportsDenial}
                            busy={busy}
                            onConnect={() => void connect()}
                            onOpenSettings={openSettings}
                        />
                        {state === 'connected' && sync ? (
                            <SyncStatus {...sync.state} onRefresh={() => void sync.refresh()} />
                        ) : null}
                    </>
                )}
                {error ? <Alert>{error}</Alert> : null}
            </Card>
        </Screen>
    );
}

/** O último envio, o erro e o "Atualizar". O "há N min" se atualiza a cada minuto com a tela aberta. */
function SyncStatus({
    lastSyncedAt,
    error,
    syncing,
    onRefresh,
}: {
    lastSyncedAt?: Date;
    error?: string;
    syncing: boolean;
    onRefresh: () => void;
}) {
    // Um envio mais novo que o relógio da tela aparece como "agora" (`syncedAgo` não conta tempo negativo).
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 60_000);
        return () => clearInterval(timer);
    }, []);

    return (
        <>
            <Text accessibilityLiveRegion="polite" color="textSecondary">
                {syncing
                    ? 'Sincronizando…'
                    : lastSyncedAt
                      ? syncedAgo(lastSyncedAt, now)
                      : 'Ainda não sincronizado.'}
            </Text>
            {/* Uma sincronização que começa limpa o erro: com ela em andamento, não há erro a mostrar. */}
            {error ? <Alert>{error}</Alert> : null}
            <Button variant="quiet" disabled={syncing} onPress={onRefresh}>
                Atualizar
            </Button>
        </>
    );
}

function ConnectionBody({
    state,
    name,
    reportsDenial,
    busy,
    onConnect,
    onOpenSettings,
}: {
    state: HealthConnection;
    name: string;
    /** Sem o aviso de recusa (HealthKit), conectado só quer dizer que o pedido foi respondido: a tela não afirma permissão. */
    reportsDenial: boolean;
    busy: boolean;
    onConnect: () => void;
    onOpenSettings: () => void;
}) {
    switch (state) {
        case 'connected':
            return (
                <>
                    <Text>
                        {reportsDenial
                            ? `O FitHub tem permissão para ler o ${name}. Para mudar o que ele lê, use os ajustes do aparelho.`
                            : `O FitHub já pediu a leitura do ${name}. Para conferir ou mudar o que ele lê, use os ajustes do aparelho.`}
                    </Text>
                    <Button variant="quiet" onPress={onOpenSettings}>
                        Abrir ajustes
                    </Button>
                </>
            );
        case 'notConnected':
            return (
                <>
                    <Text>O {name} vai perguntar o que você libera. Você pode mudar depois nos ajustes.</Text>
                    <Button variant="primary" disabled={busy} onPress={onConnect}>
                        {`Conectar ao ${name}`}
                    </Button>
                </>
            );
        case 'denied':
            return (
                <>
                    <Text>
                        Você não liberou a leitura. Para conectar, libere o FitHub nos ajustes do {name}.
                    </Text>
                    <Button variant="primary" onPress={onOpenSettings}>
                        Abrir ajustes
                    </Button>
                </>
            );
        case 'unavailable':
            return (
                <Text>
                    O {name} não está disponível neste aparelho. Se ele estiver instalado, atualize pela loja
                    de apps e volte aqui.
                </Text>
            );
    }
}

const styles = StyleSheet.create({
    badge: { flexDirection: 'row', gap: space[2] },
});
