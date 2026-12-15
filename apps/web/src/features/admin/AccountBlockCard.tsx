import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/field';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { messageOf } from '@/features/clients/messages';
import { ApiProblemError } from '@/lib/api';
import { config } from '@/lib/config';

import {
    changeAccountBlock,
    fetchAccountBlock,
    MAX_BLOCK_REASON,
    type AccountBlock,
} from './accountBlockApi';

/** Instante da API no dia de São Paulo. */
const day = (instant: string | undefined) =>
    instant ? new Date(instant).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';

function situation(block: AccountBlock): string {
    if (block.blocked) return `Bloqueada desde ${day(block.changedAt)}. Motivo: ${block.reason ?? '—'}`;
    if (block.pending)
        return 'Desbloqueada. O login volta assim que o serviço de login responder; o FitHub tenta de novo sozinho.';
    return 'A conta não está bloqueada.';
}

/**
 * O bloqueio da conta no detalhe do admin (DEV-0334, ADR-021): bloquear desativa o login no Keycloak e encerra as
 * sessões abertas, sem apagar dado; desbloquear reativa. As duas ações pedem o motivo, que vai para a auditoria. As
 * regras de verdade são da API (motivo, autobloqueio, conta administrativa); aqui só se evita mandar o que ela
 * recusaria.
 */
export function AccountBlockCard({ accountId }: { accountId: string }) {
    const apiFetch = useApiFetch();
    const queryClient = useQueryClient();
    const [reason, setReason] = useState('');
    const [reasonError, setReasonError] = useState<string>();
    const [notice, setNotice] = useState<string>();
    const queryKey = ['admin', 'accounts', accountId, 'block'];

    const state = useQuery({
        queryKey,
        queryFn: () => fetchAccountBlock(apiFetch, config.accountApiUrl, accountId),
        retry: false,
        refetchOnWindowFocus: false,
    });
    const blocked = state.data?.blocked === true;

    const change = useMutation({
        mutationFn: () =>
            changeAccountBlock(
                apiFetch,
                config.accountApiUrl,
                accountId,
                blocked ? 'unblock' : 'block',
                reason,
            ),
        onSuccess: (next) => {
            queryClient.setQueryData(queryKey, next);
            setReason('');
            setNotice(
                next.blocked
                    ? 'Conta bloqueada. As sessões abertas foram encerradas.'
                    : 'Conta desbloqueada.',
            );
        },
        onError: (error) =>
            setReasonError(error instanceof ApiProblemError ? error.fieldErrors.reason : undefined),
    });

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (change.isPending) return;
        setNotice(undefined);
        if (!reason.trim()) {
            setReasonError('Escreva o motivo.');
            return;
        }
        setReasonError(undefined);
        change.mutate();
    };

    const generalError =
        change.error && !(change.error instanceof ApiProblemError && change.error.fieldErrors.reason) ? (
            <Alert>{messageOf(change.error)}</Alert>
        ) : null;

    return (
        <Card className="space-y-3">
            <CardTitle>Bloqueio da conta</CardTitle>
            {state.isPending ? <p role="status">Carregando o bloqueio…</p> : null}
            {state.isError ? <Alert>Bloqueio: {messageOf(state.error)}</Alert> : null}
            {state.data ? (
                <>
                    <p>{situation(state.data)}</p>
                    <p className="text-sm text-muted-foreground">
                        Bloquear desativa o login e encerra as sessões abertas no app e na web; nenhum dado é
                        apagado. Quem já está com o app ou a web aberta perde o acesso em até 5 minutos. Não
                        escreva dado de saúde no motivo: ele fica na auditoria do admin.
                    </p>
                    {notice ? <p role="status">{notice}</p> : null}
                    <form
                        noValidate
                        onSubmit={submit}
                        className="space-y-2"
                        aria-label={blocked ? 'Desbloquear a conta' : 'Bloquear a conta'}
                    >
                        <label className="block space-y-1">
                            <span className="text-sm font-medium">
                                {blocked ? 'Motivo do desbloqueio' : 'Motivo do bloqueio'}
                            </span>
                            <Textarea
                                className="block"
                                rows={2}
                                maxLength={MAX_BLOCK_REASON}
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                aria-invalid={reasonError ? true : undefined}
                                aria-describedby={reasonError ? 'bloqueio-motivo-erro' : undefined}
                            />
                        </label>
                        {reasonError ? (
                            <p id="bloqueio-motivo-erro" className="text-sm text-destructive">
                                {reasonError}
                            </p>
                        ) : null}
                        {generalError}
                        <Button
                            type="submit"
                            size="sm"
                            variant={blocked ? 'default' : 'outline'}
                            className={blocked ? undefined : 'text-destructive'}
                            disabled={change.isPending}
                        >
                            {change.isPending
                                ? 'Gravando…'
                                : blocked
                                  ? 'Desbloquear a conta'
                                  : 'Bloquear a conta'}
                        </Button>
                    </form>
                </>
            ) : null}
        </Card>
    );
}
