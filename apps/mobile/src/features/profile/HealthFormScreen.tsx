import { useEffect, useRef, useState } from 'react';
import { ApiProblemError, type HealthConsentTerms } from '../../lib/api';
import { Alert, Button, Card, Choices, Field, Screen, Text } from '../../ui';
import { BackButton } from '../../ui/Button';
import { messageOf, splitErrors, type ProfileApi } from './profileApi';
import {
    CONDITIONS,
    EMPTY_HEALTH,
    fromHealth,
    toHealthRequest,
    validateHealth,
    type Condition,
    type HealthForm,
} from './profileForm';

const FIELDS = ['conditions', 'notes', 'consent'] as const;

/** O 409 do termo mudado (DEV-0346); sem `reason` (servidor de antes dele), todo 409 conta, como antes. */
function termsChanged(error: ApiProblemError): boolean {
    return error.status === 409 && (error.reason === null || error.reason === 'TERMS_OUTDATED');
}

/**
 * Perfil de saúde do cliente (DEV-0041, FR-08). Dado sensível: vive só no estado desta tela, nunca no
 * armazenamento do aparelho. Enquanto a conta não aceitou o termo vigente do perfil de saúde (DEV-0179), a tela mostra
 * o texto e uma caixa de aceite desmarcada, e só envia com ela marcada.
 */
export function HealthFormScreen({ api, onDone }: { api: ProfileApi; onDone: () => void }) {
    const [form, setForm] = useState<HealthForm>();
    const [terms, setTerms] = useState<HealthConsentTerms>();
    const [agreed, setAgreed] = useState(false);
    const [loadError, setLoadError] = useState<string>();
    const [errors, setErrors] = useState<Partial<Record<(typeof FIELDS)[number], string>>>({});
    const [formError, setFormError] = useState<string>();
    const [saved, setSaved] = useState(false);
    const [saving, setSaving] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const inFlight = useRef(false);

    useEffect(() => {
        let active = true;
        Promise.all([api.fetchHealth(), api.fetchHealthTerms()]).then(
            ([health, current]) => {
                if (!active) return;
                setForm(health ? fromHealth(health) : EMPTY_HEALTH);
                setTerms(current);
            },
            (error) => active && setLoadError(messageOf(error)),
        );
        return () => {
            active = false;
        };
    }, [api, attempt]);

    if (loadError) {
        return (
            <Screen title="Perfil de saúde">
                <Alert>{loadError}</Alert>
                <Button
                    onPress={() => {
                        setLoadError(undefined);
                        setAttempt((current) => current + 1);
                    }}
                >
                    Tentar de novo
                </Button>
                <BackButton onPress={onDone} />
            </Screen>
        );
    }
    if (!form || !terms) {
        return (
            <Screen>
                <Text accessibilityLiveRegion="polite" color="textSecondary">
                    Carregando…
                </Text>
            </Screen>
        );
    }

    const needsConsent = !terms.accepted;

    const toggle = (condition: Condition) =>
        setForm(
            (current) =>
                current && {
                    ...current,
                    conditions: current.conditions.includes(condition)
                        ? current.conditions.filter((item) => item !== condition)
                        : [...current.conditions, condition],
                },
        );

    const submit = async () => {
        if (inFlight.current) return;
        setFormError(undefined);
        setSaved(false);
        const found: Partial<Record<(typeof FIELDS)[number], string>> = validateHealth(form);
        if (needsConsent && !agreed) found.consent = 'Para salvar, aceite o termo do perfil de saúde.';
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        inFlight.current = true;
        setSaving(true);
        try {
            const body = needsConsent
                ? { ...toHealthRequest(form), consent: true, termsVersion: terms.termsVersion }
                : toHealthRequest(form);
            setForm(fromHealth(await api.saveHealth(body)));
            if (needsConsent) setTerms({ ...terms, accepted: true });
            setSaved(true);
        } catch (error) {
            const { fieldErrors, formError: general } = splitErrors(error, FIELDS);
            setErrors(fieldErrors);
            setFormError(general);
            // O termo mudou com a tela aberta (409 TERMS_OUTDATED) ou a API pede o aceite (400 em consent): a tela
            // busca o termo vigente e volta a pedir o aceite, com a caixa desmarcada. O 409 sem reason (servidor de
            // antes dele) vale como termo mudado; o PROFILE_REQUIRED só mostra a mensagem (DEV-0346).
            if (error instanceof ApiProblemError && (termsChanged(error) || 'consent' in error.fieldErrors)) {
                setAgreed(false);
                api.fetchHealthTerms().then(setTerms, () => undefined);
            }
        } finally {
            inFlight.current = false;
            setSaving(false);
        }
    };

    return (
        <Screen title="Perfil de saúde">
            <Choices
                label="Condições"
                options={CONDITIONS}
                selected={form.conditions}
                onToggle={toggle}
                error={errors.conditions}
            />
            <Field
                label="Observações"
                multiline
                value={form.notes}
                onChangeText={(notes) => setForm((current) => current && { ...current, notes })}
                error={errors.notes}
            />
            {needsConsent ? (
                <Card>
                    <Text variant="bodyStrong">Termo do perfil de saúde, versão {terms.termsVersion}</Text>
                    <Text>{terms.termsText}</Text>
                    <Choices
                        label="Aceite do termo"
                        options={[{ value: 'agree', label: 'Li e aceito o termo do perfil de saúde' }]}
                        selected={agreed ? ['agree'] : []}
                        onToggle={() => setAgreed((current) => !current)}
                        error={errors.consent}
                    />
                </Card>
            ) : null}
            {formError ? <Alert>{formError}</Alert> : null}
            {saved ? (
                <Text accessibilityLiveRegion="polite" color="success">
                    Perfil de saúde salvo.
                </Text>
            ) : null}
            <Button variant="primary" onPress={() => void submit()} disabled={saving}>
                {saving ? 'Salvando…' : 'Salvar saúde'}
            </Button>
            <BackButton onPress={onDone} />
        </Screen>
    );
}
