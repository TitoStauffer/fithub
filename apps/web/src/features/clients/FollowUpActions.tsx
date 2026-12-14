import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/field';
import { useProfessionalTerms } from '@/features/auth/professionalTerms';
import type { ProfessionalClient } from '@/lib/clientApi';

import { daysUntil, monthsLabel, plusMonths, MAX_MONTHS, SHORTCUTS, shortcutDate } from './followUp';
import { messageOf } from './messages';
import { CLIENTS_KEY, useClientApi } from './useClientApi';

/**
 * Renovar a data do acompanhamento e encerrar o vínculo pela lista de clientes (DEV-0225). O vencido não abre a tela
 * do cliente (a API responde sem acesso), então as duas ações ficam aqui. Encerrar pede confirmação.
 */
export function FollowUpActions({ client, today }: { client: ProfessionalClient; today: string }) {
    const api = useClientApi();
    const terms = useProfessionalTerms();
    const queryClient = useQueryClient();
    const [panel, setPanel] = useState<'renew' | 'end'>();
    const until = client.followUpUntil ?? today;
    // Sem atalho possível (data atual a mais de 11 meses), a sugestão é a própria data atual: salvar sem mexer não
    // encurta o acompanhamento.
    const [date, setDate] = useState(
        () => shortcutDate(until, SHORTCUTS[0], today) ?? (daysUntil(until, today) >= 0 ? until : today),
    );
    const linkId = client.linkId ?? '';
    const name = client.clientName ?? terms.one;

    const renew = useMutation({
        mutationFn: (next: string) => api.renewFollowUp(linkId, next),
        onSuccess: async () => {
            setPanel(undefined);
            await queryClient.invalidateQueries({ queryKey: CLIENTS_KEY });
        },
    });
    const end = useMutation({
        mutationFn: () => api.endLink(linkId),
        onSuccess: async () => {
            setPanel(undefined);
            await queryClient.invalidateQueries({ queryKey: CLIENTS_KEY });
        },
    });

    return (
        <div className="space-y-2">
            <div className="flex gap-2">
                <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Renovar acompanhamento de ${name}`}
                    onClick={() => setPanel(panel === 'renew' ? undefined : 'renew')}
                >
                    Renovar
                </Button>
                <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Encerrar vínculo com ${name}`}
                    onClick={() => setPanel(panel === 'end' ? undefined : 'end')}
                >
                    Encerrar
                </Button>
            </div>
            {panel === 'renew' ? (
                <form
                    className="space-y-2"
                    aria-label={`Nova data do acompanhamento de ${name}`}
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (!renew.isPending) renew.mutate(date);
                    }}
                >
                    <div className="flex flex-wrap gap-2">
                        {SHORTCUTS.map((months) => {
                            const target = shortcutDate(until, months, today);
                            return (
                                <Button
                                    key={months}
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={target === undefined}
                                    onClick={() => target && setDate(target)}
                                >
                                    +{monthsLabel(months)}
                                </Button>
                            );
                        })}
                    </div>
                    <Label className="flex items-center gap-2 text-sm">
                        Acompanhamento até
                        <Input
                            type="date"
                            className="w-44"
                            min={today}
                            max={plusMonths(today, MAX_MONTHS)}
                            value={date}
                            onChange={(event) => setDate(event.target.value)}
                        />
                    </Label>
                    <Button type="submit" size="sm" disabled={renew.isPending || date === ''}>
                        Salvar data
                    </Button>
                    {renew.isError ? <Alert>{messageOf(renew.error)}</Alert> : null}
                </form>
            ) : null}
            {panel === 'end' ? (
                <div className="space-y-2 text-sm">
                    <p>Você perde o acesso aos dados deste {terms.one} na hora. Encerrar mesmo?</p>
                    <div className="flex gap-2">
                        <Button
                            variant="destructive"
                            size="sm"
                            disabled={end.isPending}
                            onClick={() => end.mutate()}
                        >
                            Confirmar encerramento
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setPanel(undefined)}>
                            Cancelar
                        </Button>
                    </div>
                    {end.isError ? <Alert>{messageOf(end.error)}</Alert> : null}
                </div>
            ) : null}
        </div>
    );
}
