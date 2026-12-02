import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { Table, TableCell, TableHead, TableRow } from '@/components/ui/table';
import { messageOf } from '@/features/clients/messages';
import { useClientApi } from '@/features/clients/useClientApi';
import { measureText } from '@/lib/number';

import { ORIGINS } from './assessmentForm';

const TYPES: Record<string, string> = { PRESENTIAL: 'Presencial', ONLINE: 'Online' };

/**
 * Histórico de avaliações do cliente vinculado (DEV-0049, FR-19): cada % de gordura aparece com a origem, porque os
 * métodos não são comparáveis entre si.
 */
export function AssessmentHistory({ clientId }: { clientId: string }) {
    const api = useClientApi();
    const history = useQuery({
        queryKey: ['professional', 'client', clientId, 'assessments'],
        queryFn: () => api.clientAssessments(clientId),
        retry: false,
    });

    return (
        <div className="space-y-3 rounded-lg border border-border bg-card p-6">
            <div className="flex items-center gap-3">
                <h4 className="font-medium">Avaliações</h4>
                <Link className="font-semibold underline" to={`/app/clientes/${clientId}/avaliacoes/nova`}>
                    Nova avaliação presencial
                </Link>
            </div>
            {history.isPending ? <p role="status">Carregando as avaliações…</p> : null}
            {history.isError ? <p role="alert">{messageOf(history.error)}</p> : null}
            {history.data && history.data.length === 0 ? (
                <p className="text-muted-foreground">Nenhuma avaliação ainda.</p>
            ) : null}
            {history.data && history.data.length > 0 ? (
                // O histórico em tabela (DEV-0217): data, tipo, peso e cada % de gordura com a origem.
                <Table aria-label="Histórico de avaliações">
                    <thead>
                        <tr>
                            <TableHead>Data</TableHead>
                            <TableHead>Tipo</TableHead>
                            <TableHead>Peso</TableHead>
                            <TableHead>% de gordura</TableHead>
                        </tr>
                    </thead>
                    <tbody>
                        {history.data.map((assessment) => (
                            <TableRow key={assessment.id}>
                                <TableCell className="whitespace-nowrap">
                                    {assessment.measuredOn
                                        ? new Date(`${assessment.measuredOn}T12:00:00`).toLocaleDateString(
                                              'pt-BR',
                                          )
                                        : ''}
                                </TableCell>
                                <TableCell>{TYPES[assessment.type ?? ''] ?? ''}</TableCell>
                                <TableCell className="whitespace-nowrap">
                                    {measureText(assessment.weightKg)} kg
                                </TableCell>
                                <TableCell>
                                    {(assessment.bodyFat ?? []).map((estimate) => (
                                        <p key={estimate.origin}>
                                            {ORIGINS[estimate.origin ?? ''] ?? estimate.origin}:{' '}
                                            {measureText(estimate.percent)}%
                                        </p>
                                    ))}
                                </TableCell>
                            </TableRow>
                        ))}
                    </tbody>
                </Table>
            ) : null}
        </div>
    );
}
