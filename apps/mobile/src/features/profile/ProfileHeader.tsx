import { StyleSheet, View } from 'react-native';

import type { ClientProfile } from '../../lib/api';
import { Card, type ColorRoles, radius, space, Text, useStyles } from '../../ui';
import { GOALS } from './profileForm';

/** As iniciais do nome: a primeira letra do primeiro e do último nome ("Ana Maria Cliente" vira "AC"). */
export function initials(name: string | undefined): string {
    const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
    const first = parts[0]?.[0] ?? '';
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
    return (first + last).toLocaleUpperCase('pt-BR');
}

/**
 * Topo do Perfil (DEV-0200, escolha do Tito): as iniciais num círculo no destaque suave, o nome e a linha "idade ·
 * objetivo". Sem foto: o app não guarda foto de perfil.
 */
export function ProfileHeader({ profile }: { profile: ClientProfile }) {
    const styles = useStyles(makeStyles);
    const goal = GOALS.find((each) => each.value === profile.goal)?.label;
    const details = [profile.age !== undefined ? `${profile.age} anos` : undefined, goal].filter(Boolean);
    return (
        <Card style={styles.card} accessible accessibilityLabel={[profile.name, ...details].join(', ')}>
            <View style={styles.avatar}>
                <Text variant="subtitle" color="onAccentSoft">
                    {initials(profile.name)}
                </Text>
            </View>
            <View style={styles.text}>
                <Text variant="subtitle">{profile.name}</Text>
                {details.length > 0 ? <Text color="textSecondary">{details.join(' · ')}</Text> : null}
            </View>
        </Card>
    );
}

const AVATAR = space[10] + space[2];

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        card: { flexDirection: 'row', alignItems: 'center' },
        avatar: {
            width: AVATAR,
            height: AVATAR,
            borderRadius: radius.full,
            backgroundColor: colors.accentSoft,
            alignItems: 'center',
            justifyContent: 'center',
        },
        text: { flex: 1, gap: space[1] },
    });
