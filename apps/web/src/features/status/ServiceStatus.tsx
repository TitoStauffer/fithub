import { useQuery } from '@tanstack/react-query';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

import { fetchAccountHealth } from './accountHealth';

type ServiceStatusProps = {
    /** Injetável nos testes; o padrão consulta o account-service. */
    checkHealth?: () => Promise<boolean>;
};

/**
 * Aviso de serviço fora do ar (DEV-0213): como no app, só aparece quando a web não alcança o FitHub, com a ação de
 * tentar de novo. Verificando ou disponível, não mostra nada: estado técnico só aparece quando atrapalha a pessoa.
 */
export function ServiceStatus({ checkHealth = fetchAccountHealth }: ServiceStatusProps) {
    const health = useQuery({ queryKey: ['account-health'], queryFn: () => checkHealth(), retry: false });

    if (health.isPending || (health.isSuccess && health.data)) return null;

    return (
        <Alert className="flex flex-wrap items-center justify-between gap-3">
            <span>Não conseguimos falar com o FitHub agora. Confira a internet e tente de novo.</span>
            <Button variant="outline" size="sm" onClick={() => void health.refetch()}>
                Tentar de novo
            </Button>
        </Alert>
    );
}
