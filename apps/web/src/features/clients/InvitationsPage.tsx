import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/field';
import { useProfessionalTerms } from '@/features/auth/professionalTerms';
import { ApiProblemError } from '@/lib/api';
import type { CreatedInvitation } from '@/lib/clientApi';

import { DEFAULT_INVITATION_MONTHS, INVITATION_MONTHS, monthsLabel } from './followUp';
import { INVITATION_STATES, messageOf } from './messages';
import { INVITATIONS_KEY, INVITE_CODE_KEY, useClientApi } from './useClientApi';

/**
 * Convites do profissional (DEV-0043, FR-10): por e-mail ou gerando link e código para compartilhar; lista e
 * cancela os pendentes; mostra e troca o código pessoal.
 */
export function InvitationsPage() {
    const api = useClientApi();
    const terms = useProfessionalTerms();
    const queryClient = useQueryClient();
    const [email, setEmail] = useState('');
    const [emailError, setEmailError] = useState<string>();
    const [created, setCreated] = useState<CreatedInvitation>();
    const [months, setMonths] = useState(DEFAULT_INVITATION_MONTHS);

    const invitations = useQuery({ queryKey: INVITATIONS_KEY, queryFn: () => api.listInvitations() });
    const code = useQuery({ queryKey: INVITE_CODE_KEY, queryFn: () => api.inviteCode() });

    const create = useMutation({
        mutationFn: (to: string | undefined) => api.createInvitation(to, months),
        onSuccess: async (invitation) => {
            setCreated(invitation);
            setEmail('');
            await queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY });
        },
        onError: (error) => {
            if (error instanceof ApiProblemError && error.fieldErrors.email)
                setEmailError(error.fieldErrors.email);
        },
    });
    const cancel = useMutation({
        mutationFn: (id: string) => api.cancelInvitation(id),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY }),
    });
    const rotate = useMutation({
        mutationFn: () => api.rotateInviteCode(),
        onSuccess: (next) => queryClient.setQueryData(INVITE_CODE_KEY, next),
    });

    const submit = (event: FormEvent, withEmail: boolean) => {
        event.preventDefault();
        if (create.isPending) return;
        setEmailError(undefined);
        setCreated(undefined);
        if (withEmail && !/^\S+@\S+\.\S+$/.test(email.trim())) {
            setEmailError('Informe um e-mail válido.');
            return;
        }
        create.mutate(withEmail ? email.trim() : undefined);
    };

    const pending = invitations.data?.filter((invitation) => invitation.state === 'PENDING') ?? [];

    return (
        <section className="max-w-2xl space-y-6">
            <h3 className="text-2xl font-bold">Convites</h3>
            <Card className="space-y-4">
                <CardTitle>Convidar {terms.one}</CardTitle>
                <form noValidate onSubmit={(event) => submit(event, true)} className="space-y-2">
                    <Label className="block space-y-1">
                        <span>E-mail do {terms.one}</span>
                        <Input
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            aria-invalid={emailError ? true : undefined}
                            aria-describedby={emailError ? 'email-erro' : undefined}
                        />
                    </Label>
                    {emailError ? (
                        <p id="email-erro" className="text-sm text-destructive">
                            {emailError}
                        </p>
                    ) : null}
                    <Label className="block space-y-1">
                        <span>Duração do acompanhamento</span>
                        <Select
                            className="block w-full"
                            value={months}
                            onChange={(event) => setMonths(Number(event.target.value))}
                        >
                            {INVITATION_MONTHS.map((option) => (
                                <option key={option} value={option}>
                                    {monthsLabel(option)}
                                </option>
                            ))}
                        </Select>
                        <span className="block text-xs text-muted-foreground">
                            Conta a partir do aceite. Depois da data, você deixa de ver os dados do{' '}
                            {terms.one}
                            até renovar.
                        </span>
                    </Label>
                    <div className="flex gap-2">
                        <Button type="submit" disabled={create.isPending}>
                            Convidar por e-mail
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={create.isPending}
                            onClick={(event) => submit(event, false)}
                        >
                            Gerar link e código
                        </Button>
                    </div>
                </form>
                {create.isError && !emailError ? <Alert>{messageOf(create.error)}</Alert> : null}
                {created ? (
                    <div role="status" className="space-y-1 rounded-md bg-accent p-4 text-accent-foreground">
                        {created.email ? (
                            <p>
                                {created.emailSent
                                    ? `Convite enviado para ${created.email}.`
                                    : `Não foi possível enviar o e-mail para ${created.email}; compartilhe o link ou o código.`}
                            </p>
                        ) : (
                            <p>Compartilhe o link ou o código com o {terms.one}.</p>
                        )}
                        <p>
                            Link: <code>{created.link}</code>
                        </p>
                        <p>
                            Código: <code>{created.code}</code>
                        </p>
                        <p className="text-sm">
                            Vale até{' '}
                            {created.expiresAt ? new Date(created.expiresAt).toLocaleDateString('pt-BR') : ''}{' '}
                            e só pode ser usado uma vez. O link e o código não aparecem de novo.
                        </p>
                        {created.followUpMonths ? (
                            <p className="text-sm">
                                Acompanhamento de {monthsLabel(created.followUpMonths)} a partir do aceite.
                            </p>
                        ) : null}
                    </div>
                ) : null}
            </Card>

            <Card className="space-y-3">
                <CardTitle>Convites pendentes</CardTitle>
                {invitations.isError ? <Alert>{messageOf(invitations.error)}</Alert> : null}
                {invitations.data && pending.length === 0 ? (
                    <p className="text-muted-foreground">
                        Nenhum convite pendente. Convide por e-mail ou gere um link e código acima: os
                        convites aguardando resposta aparecem aqui.
                    </p>
                ) : null}
                <ul className="divide-y divide-border">
                    {pending.map((invitation) => (
                        <li key={invitation.id} className="flex items-center gap-3 py-2">
                            <span className="flex-1">{invitation.email ?? 'Convite por link ou código'}</span>
                            {invitation.followUpMonths ? (
                                <span className="text-sm text-muted-foreground">
                                    {monthsLabel(invitation.followUpMonths)}
                                </span>
                            ) : null}
                            <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                                {INVITATION_STATES[invitation.state ?? ''] ?? ''}
                            </span>
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={cancel.isPending}
                                onClick={() => cancel.mutate(invitation.id ?? '')}
                                aria-label={`Cancelar convite ${invitation.email ?? 'por link ou código'}`}
                            >
                                Cancelar
                            </Button>
                        </li>
                    ))}
                </ul>
                {cancel.isError ? <Alert>{messageOf(cancel.error)}</Alert> : null}
            </Card>

            <Card className="space-y-3">
                <CardTitle>Seu código pessoal</CardTitle>
                <p className="text-sm text-muted-foreground">
                    O {terms.one} informa este código no app para pedir o vínculo. Ao trocar, o código antigo
                    deixa de valer.
                </p>
                {code.data ? (
                    <p>
                        <code aria-label="Código pessoal">{code.data}</code>
                    </p>
                ) : null}
                {code.isError ? <Alert>{messageOf(code.error)}</Alert> : null}
                <Button variant="outline" disabled={rotate.isPending} onClick={() => rotate.mutate()}>
                    Trocar código
                </Button>
            </Card>
        </section>
    );
}
