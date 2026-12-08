import { Alert, Button, Card, Skeleton, Text } from '../../ui';
import { PLUS_FEATURES, planSummary } from './plan';
import { usePlan } from './PlanProvider';

/**
 * Cartão "Seu plano" no Perfil (DEV-0237): grátis ou Plus, o motivo e até quando, e o que o Plus libera. Sem preço nem
 * link de pagamento (PRD 9.2).
 */
export function PlanCard() {
    const { entitlement, failed, retry } = usePlan();

    if (failed) {
        return (
            <Card>
                <Text variant="subtitle">Seu plano</Text>
                <Alert>Não foi possível carregar o seu plano.</Alert>
                <Button onPress={retry}>Tentar de novo</Button>
            </Card>
        );
    }
    if (!entitlement) {
        return (
            <Card>
                <Text variant="subtitle">Seu plano</Text>
                <Skeleton />
            </Card>
        );
    }

    const { title, detail } = planSummary(entitlement);
    const free = entitlement.plan === 'FREE';
    return (
        <Card>
            <Text variant="subtitle">Seu plano</Text>
            <Text>{title}</Text>
            <Text color="textSecondary">{detail}</Text>
            <Text>{free ? 'O Plus libera:' : 'O Plus inclui:'}</Text>
            {PLUS_FEATURES.map((feature) => (
                <Text key={feature} color="textSecondary">
                    • {feature}
                </Text>
            ))}
        </Card>
    );
}
