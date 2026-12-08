import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ApiProblemError, OfflineError, type MealPlanToday } from '../../lib/api';
import {
    Alert,
    Button,
    Card,
    Choice,
    type ColorRoles,
    Field,
    radius,
    Screen,
    space,
    Text,
    useStyles,
} from '../../ui';
import { borderWidth, minTouchTarget, pressedOpacity } from '../../ui/theme';
import { BackButton } from '../../ui/Button';
import { messageOf } from '../profile/profileApi';
import type { MealPhotoSource, MealShot } from './mealPhotoSource';
import {
    LOG_STATUSES,
    MAX_DEVIATION,
    PORTION_SHORTCUTS,
    amountInput,
    amountText,
    eatenFraction,
    newLogId,
    parseAmount,
    prescribedAmount,
    unitOf,
    type LogStatus,
    type MealsApi,
} from './mealsApi';

/** No lugar da foto do prato apagada por inatividade no grátis (DEV-0311). */
const PHOTO_ERASED_NOTICE =
    'As fotos desta refeição foram apagadas depois de 6 meses sem entrar no plano grátis.';

/**
 * Registro de uma refeição de hoje (DEV-0090, FR-50, FR-51): como foi (comi tudo, parcial ou não comi), a alternativa
 * usada em cada alimento, o desvio e a foto do prato. Na parcial (DEV-0255), cada alimento vem com a quantidade prescrita
 * e a pessoa ajusta só o que mudou; a aderência usa a proporção comida. O id do registro vem do aparelho e é reaproveitado na correção
 * do mesmo dia; repetir o envio não duplica.
 */
export function MealLogScreen({
    api,
    photos,
    today,
    mealPosition,
    newId = newLogId,
    onDone,
}: {
    api: MealsApi;
    photos: MealPhotoSource;
    today: MealPlanToday;
    mealPosition: number;
    newId?: () => string;
    /** Volta para as refeições de hoje; `saved` diz se o registro foi gravado. */
    onDone: (saved: boolean) => void;
}) {
    const styles = useStyles(makeStyles);
    const plan = today.plan;
    const meal = plan?.meals?.find((each) => each.position === mealPosition);
    const existing = today.logs?.find((each) => each.mealPosition === mealPosition);
    // O id fica fixo enquanto a tela está aberta: o envio repetido (sem conexão, toque duplo) corrige o mesmo registro.
    const [logId] = useState(() => existing?.id ?? newId());
    const [status, setStatus] = useState<LogStatus | undefined>(existing?.status);
    const [choices, setChoices] = useState<Record<number, number>>(() =>
        Object.fromEntries(
            (existing?.substitutions ?? []).map((each) => [each.itemPosition, each.alternative]),
        ),
    );
    // Na parcial, a quantidade comida digitada por alimento; o alimento ausente aqui foi comido como prescrito.
    const [amounts, setAmounts] = useState<Record<number, string>>(() =>
        Object.fromEntries(
            (existing?.portions ?? []).map((each) => [each.itemPosition, amountInput(each.amount ?? 0)]),
        ),
    );
    const [deviation, setDeviation] = useState(existing?.deviation ?? '');
    const [shot, setShot] = useState<MealShot>();
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [error, setError] = useState<string>();
    const [saving, setSaving] = useState(false);
    // O alimento com as trocas abertas.
    const [swapping, setSwapping] = useState<number>();

    if (!plan || !meal) {
        return (
            <Screen>
                <Alert>
                    Esta refeição não está mais no plano. Volte e abra as refeições de hoje de novo.
                </Alert>
                <BackButton onPress={() => onDone(false)} />
            </Screen>
        );
    }

    const choose = (item: number, alternative: number | undefined) => {
        setChoices((current) => {
            const next = { ...current };
            if (alternative === undefined) delete next[item];
            else next[item] = alternative;
            return next;
        });
        // Trocado o alimento, a quantidade volta à prescrita do novo.
        setAmount(item, undefined);
    };

    const setAmount = (item: number, text: string | undefined) =>
        setAmounts((current) => {
            const next = { ...current };
            if (text === undefined) delete next[item];
            else next[item] = text;
            return next;
        });

    const items = meal.items ?? [];
    const prescribed = items.map((item, index) => prescribedAmount(item, choices[index]));
    // O comido de cada alimento: o digitado, ou o prescrito quando não mudou (ou ainda não é número).
    const eaten = prescribed.map((amount, index) => {
        const typed = amounts[index] === undefined ? undefined : parseAmount(amounts[index]);
        return typed === undefined ? amount : Math.min(typed, amount);
    });
    const share = Math.round(eatenFraction(prescribed, eaten) * 100);

    /** As porções que vão para a API: só os alimentos com quantidade diferente da prescrita. */
    const portions = () =>
        prescribed.flatMap((amount, index) => {
            const typed = amounts[index] === undefined ? undefined : parseAmount(amounts[index]);
            return typed === undefined || typed === amount ? [] : [{ itemPosition: index, amount: typed }];
        });

    const choosePhoto = async (from: 'camera' | 'gallery') => {
        const chosen = from === 'camera' ? await photos.take() : await photos.pick();
        if (!chosen) return;
        if (shot?.fromCamera) await photos.discard(shot.uri).catch(() => undefined);
        setShot(chosen);
    };

    const validate = (): Record<string, string> => {
        const found: Record<string, string> = {};
        if (!status) found.status = 'Escolha como foi a refeição.';
        if (deviation.trim().length > MAX_DEVIATION)
            found.deviation = 'O desvio pode ter até 500 caracteres.';
        if (status === 'PARTIAL') {
            for (const [item, text] of Object.entries(amounts)) {
                const typed = parseAmount(text);
                const limit = prescribed[Number(item)] ?? 0;
                if (typed === undefined || typed > limit) {
                    // A unidade é a do alimento escolhido: a alternativa pode ser em ml e o principal em g.
                    const main = items[Number(item)];
                    const choice = choices[Number(item)];
                    const chosen = choice === undefined ? main : main?.alternatives?.[choice];
                    found[`amount-${item}`] =
                        `Informe de 0 a ${amountInput(limit)} ${unitOf(chosen?.baseUnit)}.`;
                }
            }
        }
        return found;
    };

    const save = async () => {
        if (saving) return;
        setError(undefined);
        const found = validate();
        setErrors(found);
        if (Object.keys(found).length > 0 || !status) return;
        setSaving(true);
        try {
            await api.log(logId, {
                planId: plan.id ?? '',
                mealPosition,
                status,
                // A refeição não feita não tem alternativa usada.
                substitutions:
                    status === 'SKIPPED'
                        ? []
                        : Object.entries(choices).map(([item, alternative]) => ({
                              itemPosition: Number(item),
                              alternative,
                          })),
                // Só a parcial leva a quantidade comida.
                portions: status === 'PARTIAL' ? portions() : [],
                deviation: deviation.trim() === '' ? undefined : deviation.trim(),
            });
            if (shot) {
                const upload = await api.requestPhotoUpload(logId, shot.contentType);
                await api.uploadPhoto(upload.uploadUrl ?? '', shot.uri, shot.contentType);
                await api.confirmPhoto(logId, upload.uploadId ?? '');
            }
            if (shot?.fromCamera) await photos.discard(shot.uri).catch(() => undefined);
            onDone(true);
        } catch (failure) {
            if (failure instanceof ApiProblemError && failure.status === 409) {
                setError(`Não deu para gravar: ${failure.message}`);
            } else if (failure instanceof ApiProblemError && Object.keys(failure.fieldErrors).length > 0) {
                setErrors(failure.fieldErrors);
            } else if (failure instanceof OfflineError) {
                setError(`${failure.message} O registro fica aqui; envie de novo quando a conexão voltar.`);
            } else {
                setError(messageOf(failure));
            }
        } finally {
            setSaving(false);
        }
    };

    return (
        <Screen title={`${existing ? 'Corrigir registro' : 'Registrar refeição'}: ${meal.name}`}>
            <Text variant="bodyStrong">Como foi?</Text>
            {/* Seletor em uma linha, escolha do Tito na DEV-0199. */}
            <View
                style={styles.segmented}
                accessibilityRole="radiogroup"
                accessibilityLabel="Como foi a refeição"
            >
                {LOG_STATUSES.map((option) => (
                    <Segment
                        key={option.value}
                        label={option.label}
                        checked={status === option.value}
                        onPress={() => setStatus(option.value)}
                    />
                ))}
            </View>
            <Text variant="secondary" color="textSecondary">
                Sem marcar nada, a refeição fica “sem registro” e não conta na aderência.
            </Text>
            {errors.status ? <Alert>{errors.status}</Alert> : null}
            {status === 'PARTIAL' ? (
                <Text variant="bodyStrong">Quanto você comeu de cada alimento? Ajuste só o que mudou.</Text>
            ) : null}
            {status && status !== 'SKIPPED' ? (
                <Card style={styles.items}>
                    {items.map((item, index) => {
                        const alternatives = item.alternatives ?? [];
                        const chosen =
                            choices[index] === undefined ? undefined : alternatives[choices[index]];
                        const open = swapping === index;
                        return (
                            <View
                                key={`${item.foodId}-${index}`}
                                style={[styles.food, index > 0 ? styles.foodDivider : null]}
                            >
                                <View style={styles.foodLine}>
                                    <View style={styles.foodName}>
                                        <Text>{chosen ? chosen.foodName : item.foodName}</Text>
                                        <Text variant="secondary" color="textSecondary">
                                            {chosen
                                                ? `${chosen.amount} ${unitOf(chosen.baseUnit)}, no lugar de ${item.foodName}`
                                                : amountText(item)}
                                        </Text>
                                    </View>
                                    {alternatives.length > 0 ? (
                                        <Pressable
                                            accessibilityRole="button"
                                            accessibilityLabel={`Trocar ${item.foodName}`}
                                            accessibilityState={{ expanded: open }}
                                            onPress={() => setSwapping(open ? undefined : index)}
                                            style={({ pressed }) => [
                                                styles.swap,
                                                pressed ? styles.pressed : null,
                                            ]}
                                        >
                                            <Text variant="bodyStrong" color="accentText">
                                                {open ? 'Fechar' : 'Trocar'}
                                            </Text>
                                        </Pressable>
                                    ) : null}
                                </View>
                                {open ? (
                                    <View style={styles.row}>
                                        <Option
                                            label={`${item.foodName} (${amountText(item)})`}
                                            checked={choices[index] === undefined}
                                            onPress={() => choose(index, undefined)}
                                        />
                                        {alternatives.map((alternative, position) => (
                                            <Option
                                                key={`${alternative.foodId}-${position}`}
                                                label={`${alternative.foodName} (${alternative.amount} ${unitOf(alternative.baseUnit)})`}
                                                checked={choices[index] === position}
                                                onPress={() => choose(index, position)}
                                            />
                                        ))}
                                    </View>
                                ) : null}
                                {status === 'PARTIAL' ? (
                                    <Portion
                                        name={chosen ? (chosen.foodName ?? '') : (item.foodName ?? '')}
                                        unit={unitOf(chosen ? chosen.baseUnit : item.baseUnit)}
                                        prescribed={prescribed[index] ?? 0}
                                        text={amounts[index] ?? amountInput(prescribed[index] ?? 0)}
                                        error={errors[`amount-${index}`]}
                                        onChange={(text) => setAmount(index, text)}
                                    />
                                ) : null}
                            </View>
                        );
                    })}
                </Card>
            ) : null}
            {status === 'PARTIAL' ? (
                <Text variant="secondary" color="textSecondary">
                    {`Você comeu cerca de ${share}% desta refeição. É essa proporção que conta na aderência.`}
                </Text>
            ) : null}
            <Field
                label="Desvio (opcional)"
                value={deviation}
                onChangeText={setDeviation}
                multiline
                maxLength={MAX_DEVIATION + 20}
                error={errors.deviation}
                placeholder="Ex.: comi pizza no lugar do jantar"
            />
            <Text color="textSecondary">
                {shot
                    ? 'Foto do prato escolhida: vai junto com o registro.'
                    : existing?.photoUrl
                      ? 'Foto do prato já enviada. Escolha outra para trocar.'
                      : existing?.photoErasedForInactivityAt
                        ? PHOTO_ERASED_NOTICE
                        : 'Foto do prato (opcional)'}
            </Text>
            <View style={styles.row}>
                <Button onPress={() => void choosePhoto('camera')}>Tirar foto</Button>
                <Button onPress={() => void choosePhoto('gallery')}>Escolher da galeria</Button>
            </View>
            {errors.photo ? <Alert>{errors.photo}</Alert> : null}
            {error ? <Alert>{error}</Alert> : null}
            <Button variant="primary" onPress={() => void save()} disabled={saving}>
                {saving ? 'Enviando…' : 'Salvar registro'}
            </Button>
            <BackButton onPress={() => onDone(false)} />
        </Screen>
    );
}

/** Um estado do seletor em uma linha: cheio no destaque quando escolhido, com o papel de rádio. */
function Segment({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
    const styles = useStyles(makeStyles);
    return (
        <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            accessibilityLabel={label}
            onPress={onPress}
            style={({ pressed }) => [
                styles.segment,
                checked ? styles.segmentOn : null,
                pressed ? styles.pressed : null,
            ]}
        >
            <Text variant="bodyStrong" color={checked ? 'onAccent' : 'accentText'}>
                {label}
            </Text>
        </Pressable>
    );
}

/** A quantidade comida de um alimento na parcial, com os atalhos sobre a prescrita (DEV-0255). */
function Portion({
    name,
    unit,
    prescribed,
    text,
    error,
    onChange,
}: {
    name: string;
    unit: string;
    prescribed: number;
    text: string;
    error?: string;
    onChange: (text: string) => void;
}) {
    const styles = useStyles(makeStyles);
    const typed = parseAmount(text);
    return (
        <View style={styles.portion}>
            <Field
                label={`Quanto comeu de ${name} (${unit})`}
                value={text}
                onChangeText={onChange}
                keyboardType="decimal-pad"
                error={error}
            />
            <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={`Atalhos de ${name}`}>
                {PORTION_SHORTCUTS.map((shortcut) => {
                    const amount = Math.round(prescribed * shortcut.share * 10) / 10;
                    return (
                        <Option
                            key={shortcut.label}
                            label={shortcut.label}
                            checked={typed === amount}
                            onPress={() => onChange(amountInput(amount))}
                        />
                    );
                })}
            </View>
            <Text variant="secondary" color="textSecondary">
                {`prescrito ${amountInput(prescribed)} ${unit}`}
            </Text>
        </View>
    );
}

/** Escolha única do registro, como pílula com o papel de rádio. */
function Option({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
    return <Choice role="radio" label={label} checked={checked} onPress={onPress} />;
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
        segmented: {
            flexDirection: 'row',
            gap: space[1],
            padding: space[1],
            backgroundColor: colors.surface,
            borderRadius: radius.md,
            borderWidth: borderWidth.control,
            borderColor: colors.divider,
        },
        segment: {
            flex: 1,
            minHeight: minTouchTarget,
            borderRadius: radius.sm,
            alignItems: 'center',
            justifyContent: 'center',
        },
        segmentOn: { backgroundColor: colors.accent },
        items: { gap: 0, paddingVertical: space[1] },
        food: { paddingVertical: space[2], gap: space[2] },
        foodDivider: { borderTopWidth: borderWidth.control, borderTopColor: colors.divider },
        foodLine: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
        foodName: { flex: 1 },
        portion: { gap: space[2] },
        swap: { minHeight: minTouchTarget, paddingHorizontal: space[2], justifyContent: 'center' },
        pressed: { opacity: pressedOpacity },
    });
