import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/field';
import { Table, TableCell, TableHead, TableRow } from '@/components/ui/table';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { messageOf } from '@/features/clients/messages';
import { ApiProblemError } from '@/lib/api';
import { config } from '@/lib/config';

import { rolesOf, searchAccounts, type AccountSummary } from './adminAccountsApi';
import { UserList } from './UserList';

/**
 * Tela "Usuários" do admin (ADR-021): a busca de contas (DEV-0330, FR-75), por e-mail exato ou por parte do nome, até 20
 * contas, e, abaixo, a lista filtrável de todas as contas (DEV-0354, FR-76). A busca acha uma conta conhecida; a lista
 * percorre as contas por tipo, plano e ativo. A busca só sai no "Buscar" (não a cada tecla), e cada conta achada fica
 * na auditoria do client-service. A linha das duas leva ao detalhe.
 */
export function UsersPage() {
    const apiFetch = useApiFetch();
    const [query, setQuery] = useState('');
    const search = useMutation({
        mutationFn: (term: string) => searchAccounts(apiFetch, config.clientApiUrl, term),
    });

    const submit = (event: FormEvent) => {
        event.preventDefault();
        search.mutate(query);
    };

    const queryError = search.error instanceof ApiProblemError ? search.error.fieldErrors.query : undefined;
    const results: AccountSummary[] = search.data ?? [];

    return (
        <section className="space-y-4">
            <div>
                <p className="text-sm text-muted-foreground">Administração</p>
                <h2 className="text-2xl font-bold">Usuários</h2>
                <p className="text-sm text-muted-foreground">
                    Busque pelo e-mail completo ou por parte do nome. Cada conta que aparece fica registrada.
                </p>
            </div>
            <form role="search" onSubmit={submit} className="flex flex-wrap items-end gap-3">
                <Label className="space-y-1">
                    <span className="block text-sm font-medium">E-mail ou nome</span>
                    <Input
                        value={query}
                        maxLength={320}
                        aria-invalid={queryError ? true : undefined}
                        onChange={(event) => setQuery(event.target.value)}
                    />
                </Label>
                <Button type="submit" disabled={search.isPending}>
                    Buscar
                </Button>
            </form>
            {search.isPending ? <p role="status">Buscando…</p> : null}
            {search.isError ? <Alert>{queryError ?? messageOf(search.error)}</Alert> : null}
            {search.isSuccess && results.length === 0 ? (
                <p className="text-muted-foreground">Nenhuma conta encontrada.</p>
            ) : null}
            {results.length > 0 ? (
                <Card className="overflow-x-auto p-2">
                    <Table aria-label="Contas encontradas">
                        <thead>
                            <tr>
                                <TableHead>Nome</TableHead>
                                <TableHead>E-mail</TableHead>
                                <TableHead>Papéis</TableHead>
                                <TableHead>Detalhe</TableHead>
                            </tr>
                        </thead>
                        <tbody>
                            {results.map((account) => (
                                <TableRow key={account.id}>
                                    <TableCell>{account.name ?? 'Sem nome'}</TableCell>
                                    <TableCell>{account.email ?? '—'}</TableCell>
                                    <TableCell>{rolesOf(account)}</TableCell>
                                    <TableCell>
                                        <Link
                                            to={`/admin/usuarios/${account.id ?? ''}`}
                                            aria-label={`Ver conta de ${account.name ?? account.email ?? 'sem nome'}`}
                                        >
                                            Ver conta
                                        </Link>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </tbody>
                    </Table>
                </Card>
            ) : null}
            {results.length === 20 ? (
                <p className="text-sm text-muted-foreground">
                    Mostrando as 20 primeiras. Refine a busca para achar outra conta.
                </p>
            ) : null}
            <UserList />
        </section>
    );
}
