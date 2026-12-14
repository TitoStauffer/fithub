import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { HealthSummary } from '../../lib/api';
import {
    Alert,
    Button,
    Card,
    type ColorRoles,
    iconSize,
    ListItem,
    radius,
    Skeleton,
    space,
    Text,
    useColors,
    useStyles,
} from '../../ui';
import { disabledOpacity, minTouchTarget, pressedOpacity } from '../../ui/theme';
import { messageOf } from '../profile/profileApi';
import { alertText, dayTiles, onlyPhone, todayOf } from './healthDay';
import type { HealthConnection, HealthPlatform } from './healthPlatform';
import { syncedAgo, type HealthSyncState } from './healthSync';
import { useHealthSync } from './HealthSyncProvider';

/**
 * Cartão "Seu dia" no Hoje (DEV-0323, PRD FR-73), do esboço aprovado pelo Tito em 08/12/2026: no cabeçalho, o
 * "Atualizar" (ícone) e há quanto tempo foi o último envio; uma grade 2×2 com passos, sono, calorias ativas e FC de
 * repouso de hoje; o aviso por regra (DEV-0320, só no Plus) logo abaixo. A métrica sem dado sai do cartão, e só com o
 * celular a grade vira passos e distância, com o texto de que sono e coração aparecem quando houver dados. Sem a conexão
 * com o app de saúde, vira um convite discreto para conectar; no aparelho sem app de saúde, não aparece.
 *
 * Só existe com a sincronização ligada (`useHealthSync`), que fica atrás das áreas em construção (`showPreviewFeatures`):
 * desligada, o cartão nem consulta o app de saúde. Depois de cada sincronização, relê o resumo.
 */
export function HealthDayCard({
    platform,
    loadWeek,
    onConnect,
}: {
    platform: HealthPlatform;
    /** O resumo da semana do health-service; o último dia é hoje. */
    loadWeek: () => Promise<HealthSummary>;
    /** Abre "Conectar app de saúde" (DEV-0321). */
    onConnect: () => void;
}) {
    const styles = useStyles(makeStyles);
    const sync = useHealthSync();
    const enabled = sync !== undefined;
    const syncing = sync?.state.syncing ?? false;
    const [connection, setConnection] = useState<HealthConnection>();
    const [summary, setSummary] = useState<HealthSummary>();
    const [error, setError] = useState<string>();
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        // Sem a sincronização (área em construção desligada), nem o módulo nativo do app de saúde é carregado.
        if (!enabled) return;
        // Sem descarte da leitura velha: o app de saúde é o mesmo enquanto a tela vive (a `HealthPlatform` da área).
        void platform.status().then(setConnection);
    }, [platform, enabled]);

    const connected = connection === 'connected';
    useEffect(() => {
        // Durante a sincronização os totais ainda vão mudar: o resumo é lido quando ela termina.
        if (!connected || syncing) return;
        let active = true;
        // Uma leitura que começou antes da sincronização chega velha e é descartada.
        const settle = (apply: () => void) => {
            if (active) apply();
        };
        loadWeek().then(
            (found) =>
                settle(() => {
                    setSummary(found);
                    setError(undefined);
                }),
            (failure) => settle(() => setError(messageOf(failure))),
        );
        return () => {
            active = false;
        };
    }, [loadWeek, connected, syncing, attempt]);

    if (connection === 'notConnected' || connection === 'denied') {
        return (
            <Card style={styles.invite}>
                <ListItem
                    title="Conectar app de saúde"
                    subtitle={`Veja aqui seus passos, sono e coração do dia, pelo ${platform.name}.`}
                    onPress={onConnect}
                />
            </Card>
        );
    }
    // Ainda lendo a conexão, ou o aparelho sem app de saúde. O `!sync` só estreita o tipo: com a conexão lida, há a
    // sincronização.
    if (connection !== 'connected' || !sync) return null;

    const day = summary ? todayOf(summary) : undefined;
    const tiles = day ? dayTiles(day) : [];
    const alerts = (summary?.alerts ?? []).flatMap((alert) => {
        const text = alertText(alert, platform.name);
        return text ? [text] : [];
    });

    return (
        <Card>
            <View style={styles.header}>
                <Text variant="subtitle" accessibilityRole="header" style={styles.title}>
                    Seu dia
                </Text>
                <SyncHeader {...sync.state} onRefresh={() => void sync.refresh()} />
            </View>
            {/* Uma sincronização que começa limpa o erro: com ela em andamento, não há erro a mostrar. */}
            {sync.state.error ? <Alert>{sync.state.error}</Alert> : null}
            {error ? (
                <>
                    <Alert>{error}</Alert>
                    <Button
                        variant="quiet"
                        onPress={() => {
                            setError(undefined);
                            setAttempt((current) => current + 1);
                        }}
                    >
                        Tentar de novo
                    </Button>
                </>
            ) : day === undefined ? (
                <Skeleton lines={2} />
            ) : (
                <>
                    {tiles.length > 0 ? (
                        <View style={styles.tiles}>
                            {tiles.map((tile) => (
                                <View
                                    key={tile.key}
                                    testID={`health-${tile.key}`}
                                    style={styles.tile}
                                    accessible
                                    accessibilityLabel={tile.spoken}
                                >
                                    <Text variant="caption" color="textSecondary">
                                        {tile.label}
                                    </Text>
                                    <Text variant="title" tabular>
                                        {tile.value}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    ) : (
                        <Text color="textSecondary">Ainda sem dados de hoje.</Text>
                    )}
                    {onlyPhone(day) ? (
                        <Text variant="secondary" color="textSecondary">
                            Sem relógio? Passos e distância vêm só do celular; sono e coração aparecem quando
                            houver dados.
                        </Text>
                    ) : null}
                    {alerts.map((text) => (
                        <View key={text} testID="health-alert" style={styles.alert}>
                            <Text color="onAccentSoft">{text}</Text>
                        </View>
                    ))}
                </>
            )}
        </Card>
    );
}

/**
 * O cabeçalho compacto do esboço: há quanto tempo foi o último envio ("há 5 min") e o "Atualizar" como ícone, com o nome
 * para o leitor de tela. O tempo se atualiza a cada minuto com a tela aberta.
 */
function SyncHeader({ lastSyncedAt, syncing, onRefresh }: HealthSyncState & { onRefresh: () => void }) {
    const styles = useStyles(makeStyles);
    const colors = useColors();
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 60_000);
        return () => clearInterval(timer);
    }, []);

    return (
        <View style={styles.sync}>
            <Text variant="caption" color="textSecondary" accessibilityLiveRegion="polite">
                {syncing
                    ? 'atualizando…'
                    : lastSyncedAt
                      ? // "Sincronizado há 5 min" sem o "Sincronizado": o mesmo arredondamento da tela de conexão.
                        syncedAgo(lastSyncedAt, now).replace('Sincronizado ', '')
                      : 'não sincronizado'}
            </Text>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel="Atualizar"
                disabled={syncing}
                onPress={onRefresh}
                style={({ pressed }) => [
                    styles.refresh,
                    pressed ? styles.pressed : null,
                    syncing ? styles.disabled : null,
                ]}
            >
                <RefreshCw size={iconSize.small} color={colors.accentText} />
            </Pressable>
        </View>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        invite: { gap: 0, paddingVertical: space[1] },
        header: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
        title: { flex: 1 },
        sync: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
        refresh: {
            minWidth: minTouchTarget,
            minHeight: minTouchTarget,
            alignItems: 'center',
            justifyContent: 'center',
        },
        pressed: { opacity: pressedOpacity },
        disabled: { opacity: disabledOpacity },
        tiles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space[3], marginVertical: space[1] },
        tile: { width: '50%', gap: space[1] },
        alert: { backgroundColor: colors.accentSoft, borderRadius: radius.sm, padding: space[3] },
    });
