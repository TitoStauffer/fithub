import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';

import { Alert } from '@/components/ui/alert';
import { Card, CardTitle } from '@/components/ui/card';
import { Table, TableCell, TableHead, TableRow } from '@/components/ui/table';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { messageOf } from '@/features/clients/messages';
import { MONEY } from '@/features/subscription/subscription';
import { ApiProblemError } from '@/lib/api';
import { config } from '@/lib/config';

import { AccountBlockCard } from './AccountBlockCard';
import {
    fetchAccountBilling,
    fetchAccountDetail,
    PROFESSIONAL_TYPE_LABELS,
    rolesOf,
    type AccountLink,
} from './adminAccountsApi';
import { PendingInvitationsCard } from './PendingInvitationsCard';
import { PlusCourtesyCard } from './PlusCourtesyCard';

const PLANS: Record<string, string> = {
    START: 'Início (grátis)',
    PROFESSIONAL: 'Profissional',
    UNLIMITED: 'Ilimitado',
};
const REGISTRATION: Record<string, string> = {
    DECLARED: 'declarado, a conferir',
    VERIFIED: 'conferido',
    REJECTED: 'não confere',
};
const PLUS_REASONS: Record<string, string> = {
    LINKED: 'pelo vínculo com o profissional',
    AFTER_LINK: 'nos 30 dias depois do vínculo',
    PAID: 'pago pelo cliente',
    COURTESY: 'de cortesia',
};
const CYCLES: Record<string, string> = { MONTHLY: 'mensal', YEARLY: 'anual' };
const PRODUCTS: Record<string, string> = { PROFESSIONAL_PLAN: 'Plano do profissional', PLUS: 'Plus' };
const LINK_STATES: Record<string, string> = { ACTIVE: 'Ativo', EXPIRED: 'Vencido', ENDED: 'Encerrado' };

/** Instante da API no dia de São Paulo, como o resto do produto conta os dias. */
const day = (instant: string | undefined) =>
    instant ? new Date(instant).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';
/** Dia do calendário ("2026-11-20") sem passar por fuso. */
const calendarDay = (date: string | undefined) => (date ? date.split('-').reverse().join('/') : '—');

function linkState(link: AccountLink): string {
    const state = LINK_STATES[link.state ?? ''] ?? '—';
    return link.endedAt ? `${state} em ${day(link.endedAt)}` : state;
}

/**
 * Detalhe da conta do admin (DEV-0330, FR-75, ADR-021): papéis, quando cada lado da conta nasceu, plano e assinatura,
 * últimos pagamentos, vínculos e último acesso. O client-service manda nome, e-mail, papéis, vínculos e último acesso;
 * o account-service, a assinatura, o Plus pago e as cobranças. A tela junta os dois, e a falha de um mantém o outro.
 * Do cliente, o admin concede e encerra o Plus de cortesia (DEV-0333); do profissional, vê os convites por e-mail
 * pendentes e os reenvia (DEV-0364).
 * Nenhum dado de saúde chega aqui; cada abertura fica na auditoria dos dois serviços.
 */
export function UserDetailPage() {
    const { accountId = '' } = useParams();
    const apiFetch = useApiFetch();
    // Cada leitura é auditada: sem releitura automática ao voltar para a janela.
    const detail = useQuery({
        queryKey: ['admin', 'accounts', accountId, 'client'],
        queryFn: () => fetchAccountDetail(apiFetch, config.clientApiUrl, accountId),
        retry: false,
        refetchOnWindowFocus: false,
    });
    const billing = useQuery({
        queryKey: ['admin', 'accounts', accountId, 'account'],
        queryFn: () => fetchAccountBilling(apiFetch, config.accountApiUrl, accountId),
        retry: false,
        refetchOnWindowFocus: false,
    });

    const account = detail.data;
    const professional = billing.data?.professional;
    const plus = billing.data?.plus;
    const payments = billing.data?.payments ?? [];
    const links = account?.links ?? [];
    const notFound = detail.error instanceof ApiProblemError && detail.error.status === 404;

    return (
        <section className="space-y-4">
            <div>
                <p className="text-sm text-muted-foreground">
                    <Link to="/admin/usuarios">Usuários</Link>
                </p>
                <h2 className="text-2xl font-bold">
                    {account ? (account.name ?? account.email ?? 'Conta sem nome') : 'Conta'}
                </h2>
                {account?.email ? <p className="text-muted-foreground">{account.email}</p> : null}
            </div>
            {detail.isPending || billing.isPending ? <p role="status">Carregando a conta…</p> : null}
            {notFound ? <Alert>Conta não encontrada.</Alert> : null}
            {detail.isError && !notFound ? (
                <Alert>Papéis, vínculos e último acesso: {messageOf(detail.error)}</Alert>
            ) : null}
            {billing.isError ? <Alert>Assinatura e pagamentos: {messageOf(billing.error)}</Alert> : null}

            {account ? (
                <Card className="space-y-2">
                    <CardTitle>Conta</CardTitle>
                    <ul className="space-y-1">
                        <li>
                            Papéis:{' '}
                            {rolesOf({
                                client: !!account.client,
                                professionalType: account.professional?.type,
                            })}
                        </li>
                        {account.client ? <li>Cliente desde {day(account.client.createdAt)}</li> : null}
                        {account.professional ? (
                            <li>Profissional desde {day(account.professional.registeredAt)}</li>
                        ) : null}
                        {account.client ? (
                            <li>
                                Último acesso como cliente:{' '}
                                {account.client.lastAccessOn
                                    ? calendarDay(account.client.lastAccessOn)
                                    : 'nenhum registrado'}
                            </li>
                        ) : null}
                        {account.professional ? (
                            <li>
                                Último acesso como profissional:{' '}
                                {account.professional.lastAccessOn
                                    ? calendarDay(account.professional.lastAccessOn)
                                    : 'nenhum registrado'}
                            </li>
                        ) : null}
                    </ul>
                </Card>
            ) : null}

            {account ? <AccountBlockCard accountId={accountId} /> : null}

            {account?.client || professional || plus ? (
                <Card className="space-y-2">
                    <CardTitle>Plano e assinatura</CardTitle>
                    <ul className="space-y-1">
                        {professional ? (
                            <>
                                <li>
                                    Profissional: {PLANS[professional.plan ?? ''] ?? '—'}
                                    {professional.status === 'ACTIVE' && professional.paidUntil
                                        ? `, pago até ${day(professional.paidUntil)}`
                                        : ''}
                                </li>
                                <li>
                                    Assinatura no Asaas:{' '}
                                    {professional.billingPlan
                                        ? `renova no ${PLANS[professional.billingPlan] ?? professional.billingPlan}`
                                        : 'nenhuma ativa'}
                                </li>
                                <li>
                                    Registro no conselho:{' '}
                                    {REGISTRATION[professional.registration ?? ''] ?? '—'}
                                </li>
                            </>
                        ) : null}
                        {account?.client ? (
                            <li>
                                Cliente:{' '}
                                {account.client.plan === 'PLUS'
                                    ? `Plus ${PLUS_REASONS[account.client.plusReason ?? ''] ?? ''}`.trim()
                                    : 'Grátis'}
                            </li>
                        ) : null}
                        {plus ? (
                            <li>
                                Plus pago:{' '}
                                {plus.active ? `vale até ${day(plus.paidUntil)}` : 'não vale agora'}
                                {plus.renewingCycle
                                    ? `, renova no ciclo ${CYCLES[plus.renewingCycle] ?? plus.renewingCycle}`
                                    : ', sem renovação'}
                            </li>
                        ) : null}
                    </ul>
                </Card>
            ) : null}

            {account?.client ? (
                <PlusCourtesyCard accountId={accountId} courtesy={account.client.plusCourtesy} />
            ) : null}

            {account?.professional ? (
                <PendingInvitationsCard
                    accountId={accountId}
                    professionalType={account.professional.type}
                    invitations={account.professional.pendingInvitations ?? []}
                />
            ) : null}

            {billing.data ? (
                <Card className="space-y-2">
                    <CardTitle>Últimos pagamentos</CardTitle>
                    {payments.length === 0 ? (
                        <p className="text-muted-foreground">Nenhum pagamento confirmado.</p>
                    ) : (
                        <Table aria-label="Últimos pagamentos">
                            <thead>
                                <tr>
                                    <TableHead>Data</TableHead>
                                    <TableHead>O quê</TableHead>
                                    <TableHead>Valor</TableHead>
                                    <TableHead>Estado</TableHead>
                                </tr>
                            </thead>
                            <tbody>
                                {payments.map((payment, index) => (
                                    <TableRow key={`${payment.confirmedAt ?? ''}-${index}`}>
                                        <TableCell>{day(payment.confirmedAt)}</TableCell>
                                        <TableCell>{PRODUCTS[payment.product ?? ''] ?? '—'}</TableCell>
                                        <TableCell>{MONEY.format(payment.value ?? 0)}</TableCell>
                                        <TableCell>
                                            {payment.status === 'REFUNDED' ? 'Estornado' : 'Confirmado'}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </tbody>
                        </Table>
                    )}
                </Card>
            ) : null}

            {account ? (
                <Card className="space-y-2">
                    <CardTitle>Vínculos</CardTitle>
                    {links.length === 0 ? (
                        <p className="text-muted-foreground">Nenhum vínculo.</p>
                    ) : (
                        <Table aria-label="Vínculos">
                            <thead>
                                <tr>
                                    <TableHead>Com quem</TableHead>
                                    <TableHead>Papel da conta</TableHead>
                                    <TableHead>Desde</TableHead>
                                    <TableHead>Acompanhamento até</TableHead>
                                    <TableHead>Situação</TableHead>
                                </tr>
                            </thead>
                            <tbody>
                                {links.map((link) => (
                                    <TableRow key={link.id}>
                                        <TableCell>
                                            <Link to={`/admin/usuarios/${link.otherPartyId ?? ''}`}>
                                                {link.otherPartyName ?? 'Sem nome'}
                                            </Link>
                                        </TableCell>
                                        <TableCell>
                                            {link.side === 'CLIENT'
                                                ? `Cliente (${PROFESSIONAL_TYPE_LABELS[link.professionalType ?? ''] ?? '—'})`
                                                : (PROFESSIONAL_TYPE_LABELS[link.professionalType ?? ''] ??
                                                  '—')}
                                        </TableCell>
                                        <TableCell>{day(link.startedAt)}</TableCell>
                                        <TableCell>{calendarDay(link.followUpUntil)}</TableCell>
                                        <TableCell>{linkState(link)}</TableCell>
                                    </TableRow>
                                ))}
                            </tbody>
                        </Table>
                    )}
                </Card>
            ) : null}
        </section>
    );
}
