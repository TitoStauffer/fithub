import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import { messageOf } from '@/features/clients/messages';
import { useTrainingApi } from '@/features/exercises/useTrainingApi';
import { Table, TableCell, TableHead, TableRow } from '@/components/ui/table';

function todayIso(now: Date): string {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Fichas vencendo (DEV-0064, FR-32): as fichas publicadas dos alunos vinculados que vencem nos próximos 7 dias ou já
 * venceram, cada uma levando ao aluno.
 */
export function ExpiringPlansPage({ now = new Date() }: { now?: Date }) {
    const api = useTrainingApi();
    const plans = useQuery({
        queryKey: ['personal', 'plans', 'expiring'],
        queryFn: () => api.expiringPlans(),
    });
    const today = todayIso(now);

    return (
        <section className="space-y-3">
            <h3 className="text-2xl font-bold">Fichas vencendo</h3>
            <p className="text-sm text-muted-foreground">
                Fichas publicadas que vencem nos próximos 7 dias ou já venceram.
            </p>
            {plans.isPending ? <p role="status">Carregando…</p> : null}
            {plans.isError ? (
                <div role="alert" className="space-y-2">
                    <p>{messageOf(plans.error)}</p>
                    <Button type="button" size="sm" variant="outline" onClick={() => void plans.refetch()}>
                        Tentar de novo
                    </Button>
                </div>
            ) : null}
            {plans.data && plans.data.length === 0 ? <p>Nenhuma ficha vencendo agora.</p> : null}
            {plans.data && plans.data.length > 0 ? (
                <Table aria-label="Fichas vencendo">
                    <thead>
                        <tr>
                            <TableHead>Aluno</TableHead>
                            <TableHead>Ficha</TableHead>
                            <TableHead>Validade</TableHead>
                        </tr>
                    </thead>
                    <tbody>
                        {plans.data.map((plan) => {
                            const expired = (plan.expiresOn ?? '') < today;
                            return (
                                <TableRow key={plan.planId}>
                                    <TableCell>
                                        <Link
                                            className="font-semibold underline"
                                            to={`/app/clientes/${plan.clientId ?? ''}`}
                                        >
                                            {plan.clientName ?? 'Aluno'}
                                        </Link>
                                    </TableCell>
                                    <TableCell>{plan.name}</TableCell>
                                    <TableCell>
                                        <span
                                            className={
                                                expired ? 'font-semibold text-destructive' : 'font-semibold'
                                            }
                                        >
                                            {expired ? 'venceu em' : 'vence em'} {plan.expiresOn}
                                        </span>
                                        {expired ? (
                                            <strong className="ml-2 text-destructive">Vencida</strong>
                                        ) : null}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </tbody>
                </Table>
            ) : null}
        </section>
    );
}
