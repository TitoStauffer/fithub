import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Label, Select } from '@/components/ui/field';
import { Table, TableCell, TableHead, TableRow } from '@/components/ui/table';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { messageOf } from '@/features/clients/messages';
import { config } from '@/lib/config';

import {
    fetchAccountsBilling,
    listAccounts,
    rolesOf,
    type AccountListRequest,
    type ListedAccount,
    type ListedBilling,
} from './adminAccountsApi';

/** Os filtros na URL, em português, e o valor de cada um na API. Valor desconhecido na URL vale como "qualquer". */
const TYPES = { cliente: 'CLIENT', profissional: 'PROFESSIONAL' } as const;
const PLANS = { gratis: 'FREE', plus: 'PLUS', pago: 'PAID' } as const;
const ACTIVE = { sim: true, nao: false } as const;
const SORTS = { criacao: 'CREATED_AT', acesso: 'LAST_ACCESS', pagamento: 'PAID_UNTIL' } as const;

const PROFESSIONAL_PLANS: Record<string, string> = {
    START: 'Início (grátis)',
    PROFESSIONAL: 'Profissional',
    UNLIMITED: 'Ilimitado',
};

/** O valor da API para o valor da URL; um valor desconhecido (inclusive vazio) vale como "qualquer". */
function pick<T extends Record<string, unknown>>(options: T, value: string | null): T[keyof T] | undefined {
    return value === null ? undefined : (options as Record<string, T[keyof T] | undefined>)[value];
}

/** O que a URL pede: os filtros da API e a página, a partir de 1 na URL e de 0 na API. */
function requestOf(params: URLSearchParams): AccountListRequest & { page: number } {
    const page = Number.parseInt(params.get('pagina') ?? '', 10);
    return {
        type: pick(TYPES, params.get('tipo')),
        plan: pick(PLANS, params.get('plano')),
        active: pick(ACTIVE, params.get('ativo')),
        sort: pick(SORTS, params.get('ordem')) ?? 'CREATED_AT',
        // parseInt dá NaN para o que não é número, e NaN > 1 é falso.
        page: page > 1 ? page - 1 : 0,
    };
}

/** Instante da API no dia de São Paulo. */
const day = (instant: string | undefined) =>
    instant ? new Date(instant).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';
/** Dia do calendário ("2026-11-20") sem passar por fuso. */
const calendarDay = (date: string | undefined) => (date ? date.split('-').reverse().join('/') : '—');

function planText(account: ListedAccount, billing: ListedBilling | undefined): string {
    const client = account.client ? (account.client.plan === 'PLUS' ? 'Plus' : 'Grátis') : null;
    // O plano exato vem do account-service; sem ele, o client-service já sabe se o período pago vale.
    const professional = account.professional
        ? (PROFESSIONAL_PLANS[billing?.professional?.plan ?? ''] ??
          (account.professional.paid ? 'Pago' : 'Início (grátis)'))
        : null;
    if (client && professional) return `Cliente: ${client} · Profissional: ${professional}`;
    return client ?? professional ?? '—';
}

function chargeText(charge: { nextChargeOn?: string; overdue?: boolean } | undefined): string | null {
    if (!charge || (!charge.nextChargeOn && !charge.overdue)) return null;
    if (!charge.nextChargeOn) return 'Atrasado';
    return `${calendarDay(charge.nextChargeOn)}${charge.overdue ? ' (atrasado)' : ''}`;
}

function nextCharge(billing: ListedBilling | undefined): string {
    const professional = chargeText(billing?.professional);
    const plus = chargeText(billing?.plus);
    if (professional && plus) return `Profissional: ${professional} · Plus: ${plus}`;
    return professional ?? plus ?? '—';
}

/**
 * A lista filtrável de contas do admin (DEV-0354, FR-76, ADR-021), na tela "Usuários", abaixo da busca. Os filtros e a
 * página ficam na URL (`tipo`, `plano`, `ativo`, `ordem`, `pagina`), para o voltar do navegador e o link funcionarem. O
 * client-service manda a página (nome, e-mail, papéis, plano, criação e último acesso) e o account-service, a próxima
 * cobrança e o atraso das contas dela; a falha do segundo mantém a lista. Sem exportação: os dados pessoais não saem do
 * sistema. Cada página e cada conta dela ficam na auditoria dos dois serviços.
 */
export function UserList() {
    const apiFetch = useApiFetch();
    const [params, setParams] = useSearchParams();
    const request = requestOf(params);

    // Cada leitura é auditada: sem releitura automática ao voltar para a janela.
    const list = useQuery({
        queryKey: ['admin', 'accounts', 'list', request],
        queryFn: () => listAccounts(apiFetch, config.clientApiUrl, request),
        retry: false,
        refetchOnWindowFocus: false,
    });
    const accounts = list.data?.accounts ?? [];
    const ids = accounts.map((account) => account.id ?? '').filter((id) => id !== '');
    const billing = useQuery({
        queryKey: ['admin', 'accounts', 'billing', ids],
        queryFn: () => fetchAccountsBilling(apiFetch, config.accountApiUrl, ids),
        enabled: ids.length > 0,
        retry: false,
        refetchOnWindowFocus: false,
    });
    const billingById = new Map((billing.data ?? []).map((entry) => [entry.accountId, entry]));

    /** Troca um filtro e volta para a primeira página. */
    const change = (name: string, value: string) => {
        setParams((current) => {
            const next = new URLSearchParams(current);
            // O vazio ("Todos") fica na URL como "qualquer", como um valor desconhecido.
            next.set(name, value);
            next.delete('pagina');
            return next;
        });
    };
    const goTo = (page: number) => {
        setParams((current) => {
            const next = new URLSearchParams(current);
            next.set('pagina', String(page + 1));
            return next;
        });
    };

    return (
        <Card className="space-y-4">
            <CardTitle>Todas as contas</CardTitle>
            <div className="flex flex-wrap items-end gap-3">
                <Label className="space-y-1">
                    <span className="block">Tipo</span>
                    <Select
                        value={params.get('tipo') ?? ''}
                        onChange={(event) => change('tipo', event.target.value)}
                    >
                        <option value="">Todos</option>
                        <option value="cliente">Cliente</option>
                        <option value="profissional">Profissional</option>
                    </Select>
                </Label>
                <Label className="space-y-1">
                    <span className="block">Plano</span>
                    <Select
                        value={params.get('plano') ?? ''}
                        onChange={(event) => change('plano', event.target.value)}
                    >
                        <option value="">Todos</option>
                        <option value="gratis">Grátis</option>
                        <option value="plus">Plus (cliente)</option>
                        <option value="pago">Pago (profissional)</option>
                    </Select>
                </Label>
                <Label className="space-y-1">
                    <span className="block">Ativo</span>
                    <Select
                        value={params.get('ativo') ?? ''}
                        onChange={(event) => change('ativo', event.target.value)}
                    >
                        <option value="">Todos</option>
                        <option value="sim">Acessou nos últimos 30 dias</option>
                        <option value="nao">Não acessou nos últimos 30 dias</option>
                    </Select>
                </Label>
                <Label className="space-y-1">
                    <span className="block">Ordem</span>
                    <Select
                        value={params.get('ordem') ?? 'criacao'}
                        onChange={(event) => change('ordem', event.target.value)}
                    >
                        <option value="criacao">Mais novas primeiro</option>
                        <option value="acesso">Último acesso</option>
                        <option value="pagamento">Fim do período pago</option>
                    </Select>
                </Label>
            </div>

            {list.isPending ? <p role="status">Carregando as contas…</p> : null}
            {list.isError ? <Alert>{messageOf(list.error)}</Alert> : null}
            {billing.isError ? <Alert>Cobranças: {messageOf(billing.error)}</Alert> : null}
            {list.isSuccess && accounts.length === 0 ? (
                <p className="text-muted-foreground">Nenhuma conta com esses filtros.</p>
            ) : null}
            {accounts.length > 0 ? (
                <div className="overflow-x-auto">
                    <Table aria-label="Lista de contas">
                        <thead>
                            <tr>
                                <TableHead>Nome</TableHead>
                                <TableHead>E-mail</TableHead>
                                <TableHead>Tipo</TableHead>
                                <TableHead>Plano</TableHead>
                                <TableHead>Na casa desde</TableHead>
                                <TableHead>Último acesso</TableHead>
                                <TableHead>Próxima cobrança</TableHead>
                            </tr>
                        </thead>
                        <tbody>
                            {accounts.map((account) => {
                                const accountBilling = billingById.get(account.id);
                                return (
                                    <TableRow key={account.id}>
                                        <TableCell>
                                            <Link
                                                to={`/admin/usuarios/${account.id ?? ''}`}
                                                aria-label={`Abrir a conta de ${account.name ?? account.email ?? 'sem nome'}`}
                                            >
                                                {account.name ?? 'Sem nome'}
                                            </Link>
                                        </TableCell>
                                        <TableCell>{account.email ?? '—'}</TableCell>
                                        <TableCell>
                                            {rolesOf({
                                                client: !!account.client,
                                                professionalType: account.professional?.type,
                                            })}
                                        </TableCell>
                                        <TableCell>{planText(account, accountBilling)}</TableCell>
                                        <TableCell>{day(account.createdAt)}</TableCell>
                                        <TableCell>
                                            {account.lastAccessOn
                                                ? calendarDay(account.lastAccessOn)
                                                : 'Nenhum'}
                                        </TableCell>
                                        <TableCell>
                                            {billing.isPending ? '…' : nextCharge(accountBilling)}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </tbody>
                    </Table>
                </div>
            ) : null}
            {list.isSuccess ? (
                <nav aria-label="Páginas da lista" className="flex items-center gap-3">
                    <Button
                        type="button"
                        variant="outline"
                        disabled={request.page === 0}
                        onClick={() => goTo(request.page - 1)}
                    >
                        Anterior
                    </Button>
                    <span>Página {request.page + 1}</span>
                    <Button
                        type="button"
                        variant="outline"
                        disabled={!list.data.hasNext}
                        onClick={() => goTo(request.page + 1)}
                    >
                        Próxima
                    </Button>
                </nav>
            ) : null}
        </Card>
    );
}
