import { useState } from 'react';
import { Linking, View } from 'react-native';

import { privacyPolicyUrl } from '../../lib/privacyPolicy';
import { Alert, Button, Card, Screen, Text } from '../../ui';
import { HEALTH_READ_ITEMS } from './healthReadItems';

/**
 * Justificativa das permissões do Health Connect (DEV-0351): o que o Health Connect abre pelo link "Política de
 * privacidade" do pedido de permissão e pelas permissões do app. Mostra o resumo do uso dos dados de saúde (o mesmo do
 * roteiro das lojas, `docs/00-oficial/lojas/dados-de-saude.md`) e o link para a política publicada. Abre com ou sem
 * login e não lê nada da API.
 */
export function HealthRationaleScreen({
    onClose,
    policyUrl = privacyPolicyUrl(),
    openUrl = (url) => Linking.openURL(url),
}: {
    /** Volta ao app (entrada, carregamento ou área logada). */
    onClose: () => void;
    /** A política publicada; sem ela, a tela mostra só o resumo. */
    policyUrl?: string;
    openUrl?: (url: string) => Promise<unknown>;
}) {
    const [error, setError] = useState<string>();

    const openPolicy = (url: string) => {
        setError(undefined);
        openUrl(url).catch(() =>
            setError('Não deu para abrir a política de privacidade. Confira a conexão e tente de novo.'),
        );
    };

    return (
        <Screen title="Seus dados de saúde no FitHub">
            <Card>
                <Text variant="subtitle" accessibilityRole="header">
                    O que o FitHub lê
                </Text>
                <Text>Do Health Connect, só para leitura e com o app aberto:</Text>
                <View accessibilityRole="list">
                    {HEALTH_READ_ITEMS.map((item) => (
                        <Text key={item}>• {item}</Text>
                    ))}
                </View>
                <Text variant="secondary" color="textSecondary">
                    O FitHub nunca escreve no Health Connect, não lê em segundo plano e guarda só o total de
                    cada dia.
                </Text>
            </Card>
            <Card>
                <Text variant="subtitle" accessibilityRole="header">
                    Quem vê
                </Text>
                <Text>
                    Você vê todos os seus dados. Seu personal ou sua nutricionista só vê se você aceitar, um
                    profissional de cada vez, e você muda isso quando quiser. A nutricionista vê só passos,
                    calorias ativas e sono.
                </Text>
            </Card>
            <Card>
                <Text variant="subtitle" accessibilityRole="header">
                    Guarda e exclusão
                </Text>
                <Text>
                    Os totais ficam no servidor do FitHub, no Brasil, por 13 meses. Quando você exclui a
                    conta, no próprio app, eles são apagados.
                </Text>
                <Text>
                    O FitHub nunca usa seus dados de saúde em publicidade, não os vende e não os compartilha
                    com quem você não aceitou.
                </Text>
            </Card>
            {policyUrl ? (
                <Card>
                    <Text variant="subtitle" accessibilityRole="header">
                        Política de privacidade
                    </Text>
                    <Text>
                        A política completa explica todos os dados que o FitHub trata e os seus direitos.
                    </Text>
                    <Button variant="primary" onPress={() => openPolicy(policyUrl)}>
                        Ler a política de privacidade
                    </Button>
                    {error ? <Alert>{error}</Alert> : null}
                </Card>
            ) : null}
            <Button onPress={onClose}>Voltar ao FitHub</Button>
        </Screen>
    );
}
