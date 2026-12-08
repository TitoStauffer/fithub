import { Card, Text } from '../../ui';

/**
 * Aviso curto no lugar da ação travada do grátis (DEV-0237): diz que é do Plus e o que libera, sem preço nem link de
 * pagamento (PRD 9.2, regra das lojas).
 */
export function PlusNotice({ children }: { children: string }) {
    return (
        <Card accessible accessibilityLabel={`Disponível no Plus. ${children}`}>
            <Text variant="subtitle">Disponível no Plus</Text>
            <Text color="textSecondary">{children}</Text>
        </Card>
    );
}
