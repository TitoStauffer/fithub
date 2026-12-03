import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TableCell, TableHead, TableRow } from '@/components/ui/table';
import { messageOf } from '@/features/clients/messages';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { fetchRegistrationsToReview, reviewRegistration, type RegistrationReview } from '@/lib/api';
import { config } from '@/lib/config';

import { COUNCIL_LOOKUP, PROFESSIONAL_TYPES } from './councilLookup';

const QUEUE_KEY = ['admin', 'registrations', 'DECLARED'] as const;

const date = (iso: string | undefined) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '');

/**
 * Fila do admin para conferir o registro declarado dos profissionais (DEV-0269, sobre a API da DEV-0231): nome, tipo,
 * conselho e número, data do cadastro e o link da consulta pública do conselho. "Confere" e "Não confere" gravam o
 * resultado, e a fila se atualiza. A rota só abre para o papel admin; a API recusa os outros (403).
 */
export function RegistrationsPage() {
    const apiFetch = useApiFetch();
    const queryClient = useQueryClient();
    const [notice, setNotice] = useState<string>();
    const queue = useQuery({
        queryKey: QUEUE_KEY,
        queryFn: () => fetchRegistrationsToReview(apiFetch, config.accountApiUrl),
        retry: false,
    });
    const review = useMutation({
        mutationFn: ({ id, situation }: { id: string; name: string; situation: RegistrationReview }) =>
            reviewRegistration(apiFetch, config.accountApiUrl, id, situation),
        onSuccess: async (_, { name, situation }) => {
            setNotice(
                `${name}: ${situation === 'VERIFIED' ? 'registro conferido' : 'registro não confere'}.`,
            );
            await queryClient.invalidateQueries({ queryKey: QUEUE_KEY });
        },
        onError: () => setNotice(undefined),
    });
    // A API já manda do cadastro mais antigo para o mais novo; a tela garante a ordem que promete.
    const rows = [...(queue.data ?? [])].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
    // Enquanto um resultado grava, nenhum botão da fila manda outro (sem envio em dobro).
    const locked = review.isPending;

    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="text-sm text-muted-foreground">Administração</p>
                    <h2 className="text-2xl font-bold">Registros a conferir</h2>
                </div>
                {queue.data ? (
                    <p className="text-sm text-muted-foreground">
                        {rows.length} na fila · mais antigo primeiro
                    </p>
                ) : null}
            </div>
            {notice ? <p role="status">{notice}</p> : null}
            {review.isError ? <Alert>{messageOf(review.error)}</Alert> : null}
            {queue.isPending ? <p role="status">Carregando a fila…</p> : null}
            {queue.isError ? <Alert>{messageOf(queue.error)}</Alert> : null}
            {queue.data && rows.length === 0 ? (
                <p className="text-muted-foreground">Nenhum registro a conferir.</p>
            ) : null}
            {rows.length > 0 ? (
                <Card className="overflow-x-auto p-2">
                    <Table aria-label="Registros a conferir">
                        <thead>
                            <tr>
                                <TableHead>Profissional</TableHead>
                                <TableHead>Tipo</TableHead>
                                <TableHead>Conselho e número</TableHead>
                                <TableHead>Cadastro</TableHead>
                                <TableHead>Consulta</TableHead>
                                <TableHead>Resultado</TableHead>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row) => {
                                const council = row.registration?.council ?? '';
                                const lookup = COUNCIL_LOOKUP[council];
                                const name = row.name ?? '';
                                const busy = review.isPending && review.variables?.id === row.id;
                                return (
                                    <TableRow key={row.id}>
                                        <TableCell className="font-semibold">{name}</TableCell>
                                        <TableCell>
                                            {PROFESSIONAL_TYPES[row.type ?? ''] ?? row.type}
                                        </TableCell>
                                        <TableCell className="tabular-nums">
                                            {row.registration?.display}
                                        </TableCell>
                                        <TableCell className="text-muted-foreground">
                                            {date(row.createdAt)}
                                        </TableCell>
                                        <TableCell>
                                            {lookup ? (
                                                <a
                                                    href={lookup}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    aria-label={`Abrir consulta do ${council} de ${name} (abre em nova aba)`}
                                                >
                                                    Abrir consulta do {council}
                                                </a>
                                            ) : null}
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap">
                                            {/* Sem id não há para onde mandar o resultado. */}
                                            {row.id ? (
                                                <div className="flex gap-2">
                                                    <Button
                                                        size="sm"
                                                        disabled={locked}
                                                        aria-label={`Confere: ${name}`}
                                                        onClick={() =>
                                                            review.mutate({
                                                                id: row.id ?? '',
                                                                name,
                                                                situation: 'VERIFIED',
                                                            })
                                                        }
                                                    >
                                                        {busy ? 'Gravando…' : 'Confere'}
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        className="text-destructive"
                                                        disabled={locked}
                                                        aria-label={`Não confere: ${name}`}
                                                        onClick={() =>
                                                            review.mutate({
                                                                id: row.id ?? '',
                                                                name,
                                                                situation: 'REJECTED',
                                                            })
                                                        }
                                                    >
                                                        Não confere
                                                    </Button>
                                                </div>
                                            ) : null}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </tbody>
                    </Table>
                </Card>
            ) : null}
        </section>
    );
}
