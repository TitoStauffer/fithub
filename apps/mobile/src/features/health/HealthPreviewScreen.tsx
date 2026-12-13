import { StyleSheet, View } from 'react-native';

import { Badge, Button, Card, Screen, space, Text } from '../../ui';

/**
 * Área "Saúde" em construção (DEV-0339): conta o que vem aí, sem ler nada do aparelho. Só aparece com as áreas em
 * construção ligadas (`showPreviewFeatures`), no desenvolvimento e no beta, nunca no build das lojas.
 *
 * Quando a DEV-0324 entrar, esta tela vira o painel de saúde e sai de trás da configuração. O cartão "Você decide quem
 * vê" já leva à tela dos aceites (DEV-0337) por `onOpenConsents`, o mesmo caminho do bloco "Quem vê" do painel.
 */
export function HealthPreviewScreen({ onOpenConsents }: { onOpenConsents: () => void }) {
    return (
        <Screen title="Saúde">
            <View style={styles.badge}>
                <Badge>Em construção</Badge>
            </View>
            <Card>
                <Text variant="subtitle" accessibilityRole="header">
                    O que vem aí
                </Text>
                <Text>
                    Seus passos, seu sono e sua frequência cardíaca, sincronizados do Apple Saúde ou do Health
                    Connect, num lugar só.
                </Text>
            </Card>
            <Card>
                <Text variant="subtitle" accessibilityRole="header">
                    Você decide quem vê
                </Text>
                <Text>
                    Seu personal ou sua nutricionista só vê esses dados se você aceitar, um profissional de
                    cada vez.
                </Text>
                <Button onPress={onOpenConsents}>Escolher quem vê</Button>
            </Card>
            <Text variant="secondary" color="textSecondary">
                Esta área ainda está em construção. Por enquanto, o FitHub não lê nada do seu aparelho.
            </Text>
        </Screen>
    );
}

const styles = StyleSheet.create({
    badge: { flexDirection: 'row', gap: space[2] },
});
