import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/field';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { messageOf } from '@/features/clients/messages';
import { ApiProblemError } from '@/lib/api';
import { config } from '@/lib/config';

import {
    endPlusCourtesy,
    grantPlusCourtesy,
    todayInSaoPaulo,
    twelveMonthsAfter,
    type PlusCourtesy,
} from './adminAccountsApi';

/** O maior motivo que a API aceita. */
const MAX_REASON = 200;

/** Dia do calendário ("2026-11-20") sem passar por fuso. */
const calendarDay = (date: string | undefined) => (date ? date.split('-').reverse().join('/') : '—');
/** Instante da API no dia de São Paulo. */
const day = (instant: string | undefined) =>
    instant ? new Date(instant).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';

function situation(courtesy: PlusCourtesy): string {
    if (courtesy.active) return `Vale até ${calendarDay(courtesy.until)}, sem cobrança.`;
    if (courtesy.endedAt) return `Encerrada em ${day(courtesy.endedAt)}.`;
    return `Terminou em ${calendarDay(courtesy.until)}.`;
}

type Props = { accountId: string; courtesy: PlusCourtesy | undefined };

/**
 * O Plus de cortesia do cliente no detalhe da conta do admin (DEV-0333, ADR-021): a cortesia atual, a concessão até
 * uma data (de hoje até 12 meses) com o motivo e o encerramento antes da data, também com o motivo. A cortesia vale
 * como o Plus em todos os serviços e não gera cobrança. O motivo vai para a auditoria e para a exportação dos dados do
 * cliente: a tela avisa para não escrever dado de saúde. As regras de verdade são da API; aqui só se evita mandar o
 * que ela recusaria.
 */
export function PlusCourtesyCard({ accountId, courtesy }: Props) {
    const apiFetch = useApiFetch();
    const queryClient = useQueryClient();
    const today = todayInSaoPaulo();
    const maxDay = twelveMonthsAfter(today);
    const [until, setUntil] = useState('');
    const [reason, setReason] = useState('');
    const [endReason, setEndReason] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [endErrors, setEndErrors] = useState<Record<string, string>>({});
    const [notice, setNotice] = useState<string>();

    // O detalhe volta a ser lido para mostrar o plano e a cortesia novos (e essa leitura também fica auditada).
    const refresh = () =>
        queryClient.invalidateQueries({ queryKey: ['admin', 'accounts', accountId, 'client'] });
    const fieldErrorsOf = (error: unknown) =>
        error instanceof ApiProblemError ? error.fieldErrors : ({} as Record<string, string>);

    const grant = useMutation({
        mutationFn: () => grantPlusCourtesy(apiFetch, config.clientApiUrl, accountId, { until, reason }),
        onSuccess: async (granted) => {
            setNotice(`Plus de cortesia concedido até ${calendarDay(granted.until)}.`);
            setUntil('');
            setReason('');
            await refresh();
        },
        onError: (error) => setErrors(fieldErrorsOf(error)),
    });
    const end = useMutation({
        mutationFn: () => endPlusCourtesy(apiFetch, config.clientApiUrl, accountId, endReason),
        onSuccess: async () => {
            setNotice('Cortesia encerrada.');
            setEndReason('');
            await refresh();
        },
        onError: (error) => setEndErrors(fieldErrorsOf(error)),
    });
    // Uma ação por vez: nada de concessão e encerramento ao mesmo tempo, nem envio em dobro.
    const busy = grant.isPending || end.isPending;

    const submitGrant = (event: FormEvent) => {
        event.preventDefault();
        if (busy) return;
        setNotice(undefined);
        const found: Record<string, string> = {};
        if (!until) found.until = 'Escolha até quando vale a cortesia.';
        if (!reason.trim()) found.reason = 'Escreva o motivo.';
        setErrors(found);
        if (Object.keys(found).length === 0) grant.mutate();
    };

    const submitEnd = (event: FormEvent) => {
        event.preventDefault();
        if (busy) return;
        setNotice(undefined);
        const found: Record<string, string> = {};
        if (!endReason.trim()) found.reason = 'Escreva o motivo.';
        setEndErrors(found);
        if (Object.keys(found).length === 0) end.mutate();
    };

    const generalError = (error: unknown) =>
        error && Object.keys(fieldErrorsOf(error)).length === 0 ? <Alert>{messageOf(error)}</Alert> : null;

    return (
        <Card className="space-y-3">
            <CardTitle>Plus de cortesia</CardTitle>
            {courtesy ? (
                <ul className="space-y-1">
                    <li>{situation(courtesy)}</li>
                    <li>
                        Concedida em {day(courtesy.grantedAt)} até {calendarDay(courtesy.until)}. Motivo:{' '}
                        {courtesy.reason}
                    </li>
                    {courtesy.endReason ? <li>Motivo do encerramento: {courtesy.endReason}</li> : null}
                </ul>
            ) : (
                <p className="text-muted-foreground">Nenhuma cortesia concedida.</p>
            )}
            {notice ? <p role="status">{notice}</p> : null}
            <p className="text-sm text-muted-foreground">
                Não escreva dado de saúde no motivo. Ele fica na auditoria e o cliente o vê na exportação dos
                dados dele.
            </p>

            <form
                noValidate
                onSubmit={submitGrant}
                className="space-y-2"
                aria-label="Conceder Plus de cortesia"
            >
                <label className="block space-y-1">
                    <span className="text-sm font-medium">Até (último dia)</span>
                    <Input
                        type="date"
                        className="block"
                        min={today}
                        max={maxDay}
                        value={until}
                        onChange={(event) => setUntil(event.target.value)}
                        aria-invalid={errors.until ? true : undefined}
                        aria-describedby={errors.until ? 'cortesia-ate-erro' : undefined}
                    />
                </label>
                {errors.until ? (
                    <p id="cortesia-ate-erro" className="text-sm text-destructive">
                        {errors.until}
                    </p>
                ) : null}
                <label className="block space-y-1">
                    <span className="text-sm font-medium">Motivo da cortesia</span>
                    <Textarea
                        className="block"
                        rows={2}
                        maxLength={MAX_REASON}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        aria-invalid={errors.reason ? true : undefined}
                        aria-describedby={errors.reason ? 'cortesia-motivo-erro' : undefined}
                    />
                </label>
                {errors.reason ? (
                    <p id="cortesia-motivo-erro" className="text-sm text-destructive">
                        {errors.reason}
                    </p>
                ) : null}
                {generalError(grant.error)}
                <Button type="submit" size="sm" disabled={busy}>
                    {grant.isPending
                        ? 'Gravando…'
                        : courtesy?.active
                          ? 'Trocar a cortesia'
                          : 'Conceder Plus de cortesia'}
                </Button>
            </form>

            {courtesy?.active ? (
                <form noValidate onSubmit={submitEnd} className="space-y-2" aria-label="Encerrar a cortesia">
                    <label className="block space-y-1">
                        <span className="text-sm font-medium">Motivo do encerramento</span>
                        <Textarea
                            className="block"
                            rows={2}
                            maxLength={MAX_REASON}
                            value={endReason}
                            onChange={(event) => setEndReason(event.target.value)}
                            aria-invalid={endErrors.reason ? true : undefined}
                            aria-describedby={endErrors.reason ? 'cortesia-fim-erro' : undefined}
                        />
                    </label>
                    {endErrors.reason ? (
                        <p id="cortesia-fim-erro" className="text-sm text-destructive">
                            {endErrors.reason}
                        </p>
                    ) : null}
                    {generalError(end.error)}
                    <Button
                        type="submit"
                        size="sm"
                        variant="outline"
                        className="text-destructive"
                        disabled={busy}
                    >
                        {end.isPending ? 'Encerrando…' : 'Encerrar a cortesia'}
                    </Button>
                </form>
            ) : null}
        </Card>
    );
}
