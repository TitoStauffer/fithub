import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/field';
import { Table, TableCell, TableHead, TableRow } from '@/components/ui/table';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { professionalTerms } from '@/features/auth/professionalTerms';
import { messageOf } from '@/features/clients/messages';
import { ApiProblemError } from '@/lib/api';
import { config } from '@/lib/config';

import { resendInvitation, type PendingInvitation } from './adminAccountsApi';

/** O maior motivo que a API aceita. */
const MAX_REASON = 200;

/** Instante da API no dia de São Paulo. */
const day = (instant: string | undefined) =>
    instant ? new Date(instant).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';

type Props = {
    accountId: string;
    professionalType: string | undefined;
    invitations: PendingInvitation[];
};

/**
 * Os convites por e-mail pendentes do profissional no detalhe da conta do admin (DEV-0364, ADR-021): o e-mail do
 * convidado, a criação e a validade, e o reenvio com o motivo. Reenviar dá ao mesmo convite um link e um código novos,
 * com mais 7 dias, e o link anterior deixa de valer; o motivo vai para a auditoria. As regras de verdade são da API;
 * aqui só se evita mandar o que ela recusaria.
 */
export function PendingInvitationsCard({ accountId, professionalType, invitations }: Props) {
    const apiFetch = useApiFetch();
    const queryClient = useQueryClient();
    const terms = professionalTerms([professionalType === 'NUTRITIONIST' ? 'nutritionist' : 'personal']);
    const [selected, setSelected] = useState<string>();
    const [reason, setReason] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [notice, setNotice] = useState<string>();
    const [warning, setWarning] = useState<string>();

    // O detalhe volta a ser lido para mostrar a validade nova (e essa leitura também fica auditada).
    const refresh = () =>
        queryClient.invalidateQueries({ queryKey: ['admin', 'accounts', accountId, 'client'] });

    const resend = useMutation({
        mutationFn: (invitationId: string) =>
            resendInvitation(apiFetch, config.clientApiUrl, accountId, invitationId, reason),
        onSuccess: async (resent) => {
            const email = resent.invitation?.email ?? '';
            if (resent.emailSent) {
                setNotice(
                    `Convite reenviado para ${email}. O link novo vale até ${day(resent.invitation?.expiresAt)}.`,
                );
            } else {
                setWarning(
                    `O link do convite para ${email} foi trocado, mas o e-mail não saiu. O link anterior já não vale: reenvie de novo mais tarde.`,
                );
            }
            setSelected(undefined);
            setReason('');
            await refresh();
        },
        onError: async (error) => {
            setErrors(error instanceof ApiProblemError ? error.fieldErrors : {});
            // O convite deixou de estar pendente (aceito, vencido ou cancelado): o aviso fica e a lista é lida de novo.
            if (error instanceof ApiProblemError && error.reason === 'INVITATION_NOT_PENDING') {
                setWarning(messageOf(error));
                setSelected(undefined);
                await refresh();
            }
        },
    });

    const open = (invitationId: string) => {
        if (resend.isPending) return;
        setSelected(invitationId);
        setReason('');
        setErrors({});
        setNotice(undefined);
        setWarning(undefined);
        resend.reset();
    };

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (resend.isPending || !selected) return;
        const found: Record<string, string> = {};
        if (!reason.trim()) found.reason = 'Escreva o motivo.';
        setErrors(found);
        if (Object.keys(found).length === 0) resend.mutate(selected);
    };

    const generalError =
        resend.error && Object.keys(errors).length === 0 ? <Alert>{messageOf(resend.error)}</Alert> : null;

    return (
        <Card className="space-y-3">
            <CardTitle>Convites pendentes</CardTitle>
            {notice ? <p role="status">{notice}</p> : null}
            {warning ? <Alert>{warning}</Alert> : null}
            {invitations.length === 0 ? (
                <p className="text-muted-foreground">Nenhum convite por e-mail pendente.</p>
            ) : (
                <>
                    <p className="text-sm text-muted-foreground">
                        Reenviar gera um link e um código novos, que valem por 7 dias, e o link anterior deixa
                        de valer. O motivo fica na auditoria: não escreva dado de saúde.
                    </p>
                    <Table aria-label="Convites pendentes">
                        <thead>
                            <tr>
                                <TableHead>E-mail do {terms.one}</TableHead>
                                <TableHead>Criado em</TableHead>
                                <TableHead>Vale até</TableHead>
                                <TableHead>Ação</TableHead>
                            </tr>
                        </thead>
                        <tbody>
                            {invitations.map((invitation) => (
                                <TableRow key={invitation.id}>
                                    <TableCell>{invitation.email}</TableCell>
                                    <TableCell>{day(invitation.createdAt)}</TableCell>
                                    <TableCell>{day(invitation.expiresAt)}</TableCell>
                                    <TableCell>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={resend.isPending}
                                            aria-label={`Reenviar o convite para ${invitation.email ?? ''}`}
                                            onClick={() => open(invitation.id ?? '')}
                                        >
                                            Reenviar
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </tbody>
                    </Table>
                </>
            )}

            {selected ? (
                <form noValidate onSubmit={submit} className="space-y-2" aria-label="Reenviar o convite">
                    <p>
                        Reenviar o convite para{' '}
                        {invitations.find((invitation) => invitation.id === selected)?.email ?? 'o convidado'}
                        .
                    </p>
                    <label className="block space-y-1">
                        <span className="text-sm font-medium">Motivo do reenvio</span>
                        <Textarea
                            className="block"
                            rows={2}
                            maxLength={MAX_REASON}
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            aria-invalid={errors.reason ? true : undefined}
                            aria-describedby={errors.reason ? 'reenvio-motivo-erro' : undefined}
                        />
                    </label>
                    {errors.reason ? (
                        <p id="reenvio-motivo-erro" className="text-sm text-destructive">
                            {errors.reason}
                        </p>
                    ) : null}
                    {generalError}
                    <div className="flex gap-2">
                        <Button type="submit" size="sm" disabled={resend.isPending}>
                            {resend.isPending ? 'Reenviando…' : 'Reenviar o convite'}
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={resend.isPending}
                            onClick={() => setSelected(undefined)}
                        >
                            Cancelar
                        </Button>
                    </div>
                </form>
            ) : null}
        </Card>
    );
}
