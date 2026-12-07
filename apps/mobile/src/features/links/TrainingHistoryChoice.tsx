import { StyleSheet, View } from 'react-native';

import { Card, Choice, space, Text } from '../../ui';

/** As duas opções do histórico, com o que cada uma quer dizer para o cliente (DEV-0228). */
const OPTIONS: { value: boolean; label: string; detail: string }[] = [
    {
        value: true,
        label: 'Compartilhar meu histórico',
        detail: 'Ele vê todos os seus treinos e recordes, inclusive os anteriores.',
    },
    {
        value: false,
        label: 'Só a partir de hoje',
        detail: 'Ele vê só o que você registrar depois do aceite. O histórico continua seu.',
    },
];

/**
 * A escolha do histórico de treinos no aceite de um personal (DEV-0228, termo v4): se ele vê as sessões e os recordes
 * de antes do vínculo, inclusive os da ficha própria. Nenhuma opção vem marcada: o cliente decide.
 */
export function TrainingHistoryChoice({
    professionalName,
    selected,
    onSelect,
}: {
    professionalName: string;
    selected: boolean | undefined;
    onSelect: (share: boolean) => void;
}) {
    return (
        <Card>
            <Text variant="bodyStrong" accessibilityRole="header">
                Seu histórico de treinos
            </Text>
            <Text color="textSecondary">
                {professionalName} pode ver os treinos e os recordes que você registrou antes deste
                acompanhamento (com outros personais ou na sua própria ficha)?
            </Text>
            <View
                style={styles.options}
                accessibilityRole="radiogroup"
                accessibilityLabel="Histórico de treinos"
            >
                {OPTIONS.map((option) => (
                    <View key={option.label} style={styles.option}>
                        <Choice
                            role="radio"
                            label={option.label}
                            checked={selected === option.value}
                            onPress={() => onSelect(option.value)}
                        />
                        <Text variant="secondary" color="textSecondary">
                            {option.detail}
                        </Text>
                    </View>
                ))}
            </View>
        </Card>
    );
}

const styles = StyleSheet.create({
    options: { gap: space[3] },
    option: { gap: space[1], alignItems: 'flex-start' },
});
