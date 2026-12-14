import { useEffect, useRef, useState } from 'react';
import { ApiProblemError, type InvitationPreview } from '../../lib/api';
import { Alert, Button, Card, Choices, Field, Screen, Text } from '../../ui';
import { BackButton } from '../../ui/Button';
import { messageOf } from '../profile/profileApi';
import { monthsLabel } from './followUp';
import { PROFESSIONAL_LABELS, SHARED_DATA_LABELS, type LinksApi } from './linksApi';
import { RegistrationBadge } from './RegistrationBadge';
import { TrainingHistoryChoice } from './TrainingHistoryChoice';

type Target = { token: string } | { code: string };

/**
 * O 409 do aceite que oferece a troca: o cliente já tem outro profissional do mesmo tipo (DEV-0227). Decide pelo
 * `reason` (DEV-0346); sem ele (servidor de antes), vale o 409 com o nome, como antes.
 */
function currentProfessionalOf(failure: unknown): string | undefined {
    if (!(failure instanceof ApiProblemError) || failure.status !== 409) return undefined;
    if (failure.reason !== null && failure.reason !== 'CURRENT_LINK_EXISTS') return undefined;
    const name = failure.properties.currentProfessionalName;
    return typeof name === 'string' ? name : undefined;
}

/** Mensagem certa para cada recusa da API na consulta do convite. */
function lookupMessage(error: unknown): string {
    if (error instanceof ApiProblemError && error.status === 404) {
        return 'Convite não encontrado. Confira o código e tente de novo.';
    }
    return messageOf(error);
}

/**
 * Aceite do convite (DEV-0042, FR-11): pelo link (token) ou digitando o código do convite ou o código pessoal do
 * profissional. Mostra exatamente o que será compartilhado e a versão do termo, e só aceita com a confirmação
 * explícita. Recusar volta sem chamar a API: nada é criado.
 */
export function AcceptInvitationScreen({
    api,
    token,
    onDone,
}: {
    api: LinksApi;
    token?: string;
    onDone: (accepted: boolean) => void;
}) {
    const [code, setCode] = useState('');
    const [target, setTarget] = useState<Target | undefined>(token ? { token } : undefined);
    const [preview, setPreview] = useState<InvitationPreview>();
    const [agreed, setAgreed] = useState(false);
    // No convite de personal, a escolha do histórico de treinos (DEV-0228); nenhuma vem marcada.
    const [shareHistory, setShareHistory] = useState<boolean>();
    const [error, setError] = useState<string>();
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);
    // O cliente já tem outro profissional do mesmo tipo: a tela oferece a troca (DEV-0227).
    const [current, setCurrent] = useState<string>();

    useEffect(() => {
        if (!target) return;
        let active = true;
        api.lookup(target).then(
            (found) => active && setPreview(found),
            (failure: unknown) => {
                if (!active) return;
                setError(lookupMessage(failure));
                setTarget(undefined);
            },
        );
        return () => {
            active = false;
        };
    }, [api, target]);

    const accept = async (replaceCurrent = false) => {
        if (!preview || !target || inFlight.current) return;
        inFlight.current = true;
        setBusy(true);
        setError(undefined);
        try {
            await api.accept({
                ...target,
                consent: true,
                termsVersion: preview.termsVersion,
                ...(replaceCurrent ? { replaceCurrent: true } : {}),
                ...(preview.professionalType === 'PERSONAL_TRAINER'
                    ? { shareTrainingHistory: shareHistory }
                    : {}),
            });
            onDone(true);
        } catch (failure) {
            const name = currentProfessionalOf(failure);
            if (name !== undefined && !replaceCurrent) {
                setCurrent(name);
                return;
            }
            // 409 (vínculo do mesmo tipo, termo mudou) e 410 (convite sem validade) trazem a orientação da API.
            setError(messageOf(failure));
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    if (!preview) {
        // Consultando: há um alvo e ainda não veio a resposta.
        const lookingUp = target !== undefined;
        return (
            <Screen title="Aceitar convite">
                {lookingUp ? (
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Consultando o convite…
                    </Text>
                ) : null}
                <Field
                    label="Código do convite ou do profissional"
                    autoCapitalize="characters"
                    value={code}
                    onChangeText={setCode}
                />
                {error ? <Alert>{error}</Alert> : null}
                <Button
                    variant="primary"
                    disabled={lookingUp || code.trim().length === 0}
                    onPress={() => {
                        setError(undefined);
                        setTarget({ code: code.trim() });
                    }}
                >
                    Continuar
                </Button>
                <BackButton onPress={() => onDone(false)} />
            </Screen>
        );
    }

    const personal = preview.professionalType === 'PERSONAL_TRAINER';
    const ready = agreed && (!personal || shareHistory !== undefined);

    return (
        <Screen title={`${preview.professionalName} quer acompanhar você`}>
            <Text color="textSecondary">{PROFESSIONAL_LABELS[preview.professionalType ?? ''] ?? ''}</Text>
            {preview.professionalRegistrationVerified ? (
                <Card>
                    <RegistrationBadge verified />
                    <Text variant="secondary" color="textSecondary">
                        O FitHub conferiu o registro no conselho.
                    </Text>
                </Card>
            ) : null}
            <Card>
                <Text variant="bodyStrong">Ao aceitar, este profissional vai ver:</Text>
                {(preview.sharedData ?? []).map((item) => (
                    <Text key={item}>• {SHARED_DATA_LABELS[item] ?? item}</Text>
                ))}
            </Card>
            {personal ? (
                <TrainingHistoryChoice
                    professionalName={preview.professionalName ?? 'O personal'}
                    selected={shareHistory}
                    onSelect={setShareHistory}
                />
            ) : null}
            {preview.followUpMonths ? (
                <Text variant="bodyStrong">
                    Acompanhamento de {monthsLabel(preview.followUpMonths)} a partir de hoje. Depois disso, o
                    profissional deixa de ver os seus dados, a menos que renove.
                </Text>
            ) : null}
            <Text>{preview.termsText}</Text>
            <Text variant="secondary" color="textSecondary">
                Termo de consentimento, versão {preview.termsVersion}
            </Text>
            <Choices
                label="Consentimento"
                options={[{ value: 'agree', label: 'Li e concordo em compartilhar esses dados' }]}
                selected={agreed ? ['agree'] : []}
                onToggle={() => setAgreed((current) => !current)}
            />
            {current ? (
                <Card>
                    <Text variant="bodyStrong">
                        Você já tem{' '}
                        {preview.professionalType === 'NUTRITIONIST' ? 'um nutricionista' : 'um personal'}{' '}
                        ativo: {current}.
                    </Text>
                    <Text>
                        Ao trocar, {current} perde o acesso aos seus dados na hora e o vínculo com {current}{' '}
                        se encerra. Você continua com todo o seu histórico.
                    </Text>
                    <Button variant="primary" disabled={!ready || busy} onPress={() => void accept(true)}>
                        {preview.professionalType === 'NUTRITIONIST'
                            ? 'Trocar de nutricionista'
                            : 'Trocar de personal'}
                    </Button>
                    <Button variant="quiet" disabled={busy} onPress={() => setCurrent(undefined)}>
                        Manter {current}
                    </Button>
                </Card>
            ) : null}
            {error ? <Alert>{error}</Alert> : null}
            <Button variant="primary" disabled={!ready || busy} onPress={() => void accept()}>
                {busy ? 'Aceitando…' : 'Aceitar'}
            </Button>
            <Button variant="quiet" onPress={() => onDone(false)}>
                Recusar
            </Button>
        </Screen>
    );
}
