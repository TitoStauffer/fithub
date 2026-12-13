import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiProblemError } from '../../lib/api';
import { Alert, Badge, Button, Card, Choice, EmptyState, Illustration, Screen, space, Text } from '../../ui';
import { PROFESSIONAL_LABELS } from '../links/linksApi';
import { messageOf } from '../profile/profileApi';
import { consentRows, type ConsentRow, type HealthConsentsApi } from './healthConsentsApi';

interface Loaded {
    termsVersion: string;
    termsText: string;
    rows: ConsentRow[];
    /** A lista de vínculos não veio: as linhas mostram só o tipo do profissional. */
    namesMissing: boolean;
}

/** O nome que a tela mostra: o do vínculo, ou o tipo quando a lista de vínculos não veio. */
function displayName(row: ConsentRow): string {
    return row.name ?? PROFESSIONAL_LABELS[row.type ?? ''] ?? 'Profissional';
}

/**
 * Quem vê seus dados de saúde (DEV-0337, FR-68, ADR-019, item 5): um cartão por profissional vinculado, com o nome e o
 * tipo do `GET /links` juntados pelo `linkId` ao aceite do health-service. Ligar mostra o termo vigente e envia a versão
 * mostrada; desligar vai direto, sem termo. Se o termo mudou com a tela aberta (409), a tela relê e mostra o texto novo.
 *
 * Abre pelo Perfil e pelo bloco "Quem vê" do painel de saúde (DEV-0324), pela rota `HealthConsents` da pilha do Perfil.
 */
export function HealthConsentsScreen({ api }: { api: HealthConsentsApi }) {
    const [data, setData] = useState<Loaded>();
    const [loadError, setLoadError] = useState<string>();
    const [actionError, setActionError] = useState<string>();
    const [notice, setNotice] = useState<string>();
    // O profissional cujo termo está aberto, esperando o "Aceitar e compartilhar".
    const [confirming, setConfirming] = useState<string>();
    // A caixa do aceite explícito (LGPD): desmarcada a cada termo aberto e a cada texto novo depois do 409.
    const [agreed, setAgreed] = useState(false);
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);
    const [version, setVersion] = useState(0);

    useEffect(() => {
        let active = true;
        // O nome vem de outro serviço: sem a lista de vínculos, a tela abre com o tipo (o aceite é do health).
        Promise.all([api.consents(), api.links().catch(() => undefined)]).then(
            ([consents, links]) => {
                if (!active) return;
                setData({
                    termsVersion: consents.termsVersion ?? '',
                    termsText: consents.termsText ?? '',
                    rows: consentRows(consents.consents ?? [], links),
                    namesMissing: links === undefined,
                });
            },
            (failure: unknown) => active && setLoadError(messageOf(failure)),
        );
        return () => {
            active = false;
        };
    }, [api, version]);

    const reload = () => {
        setLoadError(undefined);
        setVersion((current) => current + 1);
    };

    const open = (professionalId: string) => {
        setActionError(undefined);
        setNotice(undefined);
        setAgreed(false);
        setConfirming(professionalId);
    };

    const change = async (row: ConsentRow, professionalId: string, granted: boolean) => {
        if (inFlight.current || !data) return;
        inFlight.current = true;
        setBusy(true);
        setActionError(undefined);
        setNotice(undefined);
        try {
            const body = granted ? { granted, termsVersion: data.termsVersion } : { granted };
            const updated = await api.change(professionalId, body);
            const now = updated.granted ?? granted;
            setData(
                (current) =>
                    current && {
                        ...current,
                        rows: current.rows.map((each) =>
                            each.linkId === row.linkId ? { ...each, granted: now } : each,
                        ),
                    },
            );
            setConfirming(undefined);
            setNotice(
                now
                    ? `Pronto: ${displayName(row)} vê seus dados de saúde.`
                    : `Pronto: ${displayName(row)} não vê mais seus dados de saúde.`,
            );
        } catch (failure) {
            // O termo mudou com a tela aberta: reabre o termo do mesmo profissional, com a caixa desmarcada (o aceite
            // vale para o texto que está na tela), e relê para mostrar o texto novo.
            if (failure instanceof ApiProblemError && failure.status === 409) {
                open(professionalId);
                reload();
            }
            setActionError(messageOf(failure));
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    if (!data) {
        return (
            <Screen title="Quem vê seus dados de saúde">
                {loadError ? (
                    <Alert>{loadError}</Alert>
                ) : (
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Carregando…
                    </Text>
                )}
                {loadError ? <Button onPress={reload}>Tentar de novo</Button> : null}
            </Screen>
        );
    }

    return (
        <Screen title="Quem vê seus dados de saúde">
            <Text>
                Cada profissional vinculado só vê os dados de saúde do seu celular se você ligar aqui. Você
                pode desligar quando quiser, sem encerrar o vínculo.
            </Text>
            {data.namesMissing ? (
                <Text color="textSecondary">
                    Não foi possível carregar os nomes dos profissionais agora: cada um aparece pelo tipo.
                </Text>
            ) : null}
            {data.rows.length === 0 ? (
                <EmptyState
                    illustration={<Illustration name="links" />}
                    title="Nenhum profissional vinculado."
                    message="Quando você aceitar o convite de um personal ou de uma nutricionista, ele aparece aqui, sem ver seus dados de saúde até você ligar."
                />
            ) : null}
            {data.rows.map((row) => {
                const name = displayName(row);
                const professionalId = row.professionalId;
                return (
                    <Card key={row.linkId}>
                        <Text variant="subtitle" accessibilityRole="header">
                            {name}
                        </Text>
                        {row.name && row.type ? (
                            <Text color="textSecondary">{PROFESSIONAL_LABELS[row.type]}</Text>
                        ) : null}
                        <Badge tone={row.granted ? 'accent' : 'neutral'}>
                            {row.granted ? 'Vê seus dados de saúde' : 'Não vê seus dados de saúde'}
                        </Badge>
                        {professionalId && row.granted ? (
                            <Button disabled={busy} onPress={() => void change(row, professionalId, false)}>
                                {`Parar de compartilhar com ${name}`}
                            </Button>
                        ) : null}
                        {professionalId && !row.granted && confirming !== professionalId ? (
                            <Button disabled={busy} onPress={() => open(professionalId)}>
                                {`Compartilhar com ${name}`}
                            </Button>
                        ) : null}
                        {professionalId && !row.granted && confirming === professionalId ? (
                            <View style={styles.terms}>
                                <Text variant="bodyStrong" accessibilityRole="header">
                                    {`Termo dos dados de saúde, versão ${data.termsVersion}`}
                                </Text>
                                <Text>{data.termsText}</Text>
                                <Choice
                                    label={`Li e aceito o termo de compartilhamento dos dados de saúde com ${name}`}
                                    checked={agreed}
                                    onPress={() => setAgreed((current) => !current)}
                                />
                                <Button
                                    variant="primary"
                                    disabled={!agreed || busy}
                                    onPress={() => void change(row, professionalId, true)}
                                >
                                    {`Aceitar e compartilhar com ${name}`}
                                </Button>
                                <Button variant="quiet" onPress={() => setConfirming(undefined)}>
                                    Cancelar
                                </Button>
                            </View>
                        ) : null}
                    </Card>
                );
            })}
            {actionError ? <Alert>{actionError}</Alert> : null}
            {/* A releitura depois do 409 falhou: a lista na tela fica, com o aviso e o "Tentar de novo". */}
            {loadError ? <Alert>{loadError}</Alert> : null}
            {loadError ? <Button onPress={reload}>Tentar de novo</Button> : null}
            {notice ? (
                <Text accessibilityLiveRegion="polite" color="success">
                    {notice}
                </Text>
            ) : null}
        </Screen>
    );
}

const styles = StyleSheet.create({ terms: { gap: space[2] } });
