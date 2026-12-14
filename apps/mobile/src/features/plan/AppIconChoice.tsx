import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, Choice, space, Text } from '../../ui';
import { APP_ICON_OPTIONS, type AppIcon, type AppIconPlatform } from './appIcon';
import { useIsFree, usePlan } from './PlanProvider';
import { PlusNotice } from './PlusNotice';

/** O ícone em uso no aparelho; `undefined` também quando ele não troca ícone. */
function useCurrentIcon(platform: AppIconPlatform) {
    const [icon, setIcon] = useState<AppIcon>();
    useEffect(() => {
        let active = true;
        void platform.current().then((found) => active && setIcon(found));
        return () => {
            active = false;
        };
    }, [platform]);
    return [icon, setIcon] as const;
}

/**
 * A escolha do ícone do app no Perfil (DEV-0349): com o Plus, a principal, a escura ou a mono; no grátis, o aviso de que
 * é do Plus, sem preço nem link (PRD 9.2, regra das lojas). Só o Plus confirmado libera a troca: o ícone não passa pela
 * API, então não há outra barreira. Some quando o aparelho não troca ícone ou o plano ainda não chegou.
 */
export function AppIconChoice({ platform }: { platform: AppIconPlatform }) {
    const { entitlement } = usePlan();
    const [icon, setIcon] = useCurrentIcon(platform);
    const [changing, setChanging] = useState(false);

    if (!icon || !entitlement) return null;
    if (entitlement.plan !== 'PLUS') {
        return <PlusNotice>Escolha o ícone do app: o principal, o escuro ou o preto e branco.</PlusNotice>;
    }

    const choose = (value: AppIcon) => {
        // Uma troca por vez: o sistema leva um instante, e o toque repetido não pede outra.
        if (changing || value === icon) return;
        setChanging(true);
        void platform.change(value).then((found) => {
            setChanging(false);
            if (found) setIcon(found);
        });
    };

    return (
        <Card>
            <Text variant="subtitle" accessibilityRole="header">
                Ícone do app
            </Text>
            <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Ícone do app">
                {APP_ICON_OPTIONS.map((option) => (
                    <Choice
                        key={option.value}
                        role="radio"
                        label={option.label}
                        checked={icon === option.value}
                        onPress={() => choose(option.value)}
                    />
                ))}
            </View>
            {platform.notice ? <Text color="textSecondary">{platform.notice}</Text> : null}
        </Card>
    );
}

/**
 * Sem o Plus, o ícone volta para a principal (DEV-0349). Roda dentro do `PlanProvider`, que lê o plano ao abrir as
 * abas: quem perdeu o Plus volta para a principal na abertura seguinte do app. Sem a leitura do plano (carregando ou com
 * erro), nada muda: o ícone de quem tem o Plus não volta por uma falha de rede.
 */
export function AppIconReset({ platform }: { platform: AppIconPlatform }) {
    const free = useIsFree();
    useEffect(() => {
        if (!free) return;
        void platform.current().then((icon) => {
            if (icon && icon !== 'main') void platform.change('main');
        });
    }, [free, platform]);
    return null;
}

const styles = StyleSheet.create({ options: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] } });
