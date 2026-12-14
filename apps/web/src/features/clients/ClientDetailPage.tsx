import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { AssessmentHistory } from '@/features/assessments/AssessmentHistory';
import { useAuth } from '@/features/auth/authContext';
import { useProfessionalTerms } from '@/features/auth/professionalTerms';
import { FoodRestrictionsSection } from '@/features/foodRestrictions/FoodRestrictionsSection';
import { MealPlansSection } from '@/features/mealPlans/MealPlansSection';
import { PlansSection } from '@/features/plans/PlansSection';
import { RestrictionsSection } from '@/features/restrictions/RestrictionsSection';
import { PhotoComparison } from '@/features/assessments/PhotoComparison';
import { ClientProgressSection } from '@/features/progress/ClientProgressSection';
import { measureText } from '@/lib/number';
import { PatientProgressSection } from '@/features/progress/PatientProgressSection';
import { AccessEndedError } from '@/lib/clientApi';

import { CONDITIONS, GENDERS, GOALS, initials, messageOf } from './messages';
import { CLIENTS_KEY, useClientApi } from './useClientApi';

/**
 * Cliente vinculado visto pelo profissional (DEV-0043): perfil e saúde vindos da API, que decide o acesso. Com o
 * vínculo encerrado, a próxima ação mostra que o acesso acabou (PRD §14). Encerrar pede confirmação.
 */
export function ClientDetailPage() {
    const { clientId = '' } = useParams();
    const api = useClientApi();
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const [confirming, setConfirming] = useState(false);
    // Restrições de mobilidade e fichas de treino são do personal (BR-03): a nutricionista não vê as seções.
    const { user } = useAuth();
    const terms = useProfessionalTerms();
    const personal = user?.roles.includes('personal') ?? false;
    const nutritionist = user?.roles.includes('nutritionist') ?? false;

    const profile = useQuery({
        queryKey: ['professional', 'client', clientId, 'profile'],
        queryFn: () => api.clientProfile(clientId),
        retry: false,
    });
    const health = useQuery({
        queryKey: ['professional', 'client', clientId, 'health'],
        queryFn: () => api.clientHealth(clientId),
        retry: false,
        enabled: profile.isSuccess,
    });
    const clients = useQuery({ queryKey: CLIENTS_KEY, queryFn: () => api.listClients() });
    const link = clients.data?.find((client) => client.clientId === clientId);
    const linkId = link?.linkId;

    const end = useMutation({
        mutationFn: () => api.endLink(linkId ?? ''),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: CLIENTS_KEY });
            void navigate('/app/clientes', { state: { notice: 'Vínculo encerrado.' } });
        },
    });

    const accessEnded = profile.error instanceof AccessEndedError || health.error instanceof AccessEndedError;
    if (accessEnded) {
        return (
            <section className="space-y-3">
                <Alert>
                    O acesso a este {terms.one} acabou: o vínculo foi encerrado ou o acompanhamento venceu.
                </Alert>
                <Link to="/app/clientes">Voltar para os {terms.many}</Link>
            </section>
        );
    }

    return (
        <section className="space-y-6">
            <Link className="text-sm font-semibold" to="/app/clientes">
                ← Voltar para os {terms.many}
            </Link>
            {profile.isPending ? (
                <p role="status" className="text-muted-foreground">
                    Carregando…
                </p>
            ) : null}
            {profile.isError ? <Alert>{messageOf(profile.error)}</Alert> : null}
            {profile.data ? (
                <Card className="flex flex-wrap items-center gap-5">
                    <div
                        aria-hidden="true"
                        className="flex size-14 items-center justify-center rounded-full bg-accent text-lg font-bold text-accent-foreground"
                    >
                        {initials(profile.data.name)}
                    </div>
                    <div className="space-y-1">
                        <h3 className="text-2xl font-bold">{profile.data.name}</h3>
                        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                            <span>{profile.data.age} anos</span>
                            <span>Gênero: {GENDERS[profile.data.gender ?? ''] ?? '—'}</span>
                            <span>Altura: {measureText(profile.data.heightCm)} cm</span>
                            <span>Objetivo: {GOALS[profile.data.goal ?? ''] ?? '—'}</span>
                            {link?.startedAt ? (
                                <span>
                                    Vinculado desde {new Date(link.startedAt).toLocaleDateString('pt-BR')}
                                </span>
                            ) : null}
                        </p>
                    </div>
                </Card>
            ) : null}
            {profile.data ? (
                <Card className="space-y-2">
                    <CardTitle>Saúde</CardTitle>
                    {health.isPending ? (
                        <p role="status" className="text-muted-foreground">
                            Carregando a saúde…
                        </p>
                    ) : null}
                    {health.isError ? <Alert>{messageOf(health.error)}</Alert> : null}
                    {health.isSuccess && health.data === null ? (
                        <p className="text-muted-foreground">
                            O {terms.one} ainda não informou os dados de saúde.
                        </p>
                    ) : null}
                    {health.data ? (
                        <>
                            <p>
                                Condições:{' '}
                                {(health.data.conditions ?? []).length === 0
                                    ? 'nenhuma'
                                    : (health.data.conditions ?? [])
                                          .map((item) => CONDITIONS[item] ?? item)
                                          .join(', ')}
                            </p>
                            {health.data.notes ? <p>Observações: {health.data.notes}</p> : null}
                        </>
                    ) : null}
                </Card>
            ) : null}
            {profile.data ? <AssessmentHistory clientId={clientId} /> : null}
            {profile.data ? <PhotoComparison clientId={clientId} /> : null}
            {profile.data && personal ? <RestrictionsSection clientId={clientId} /> : null}
            {profile.data && personal ? <PlansSection clientId={clientId} /> : null}
            {profile.data && personal ? <ClientProgressSection clientId={clientId} /> : null}
            {profile.data && nutritionist ? <FoodRestrictionsSection clientId={clientId} /> : null}
            {profile.data && nutritionist ? <MealPlansSection clientId={clientId} /> : null}
            {profile.data && nutritionist ? <PatientProgressSection clientId={clientId} /> : null}
            {profile.data && linkId ? (
                <div className="space-y-2 border-t border-border pt-6">
                    {!confirming ? (
                        <Button variant="outline" onClick={() => setConfirming(true)}>
                            Encerrar vínculo
                        </Button>
                    ) : (
                        <div role="group" aria-label="Confirmar encerramento" className="space-y-3">
                            <p>Você perde o acesso aos dados deste {terms.one} na hora. Encerrar mesmo?</p>
                            <Button
                                variant="destructive"
                                disabled={end.isPending}
                                onClick={() => end.mutate()}
                            >
                                Confirmar encerramento
                            </Button>
                            <Button variant="outline" onClick={() => setConfirming(false)}>
                                Cancelar
                            </Button>
                        </div>
                    )}
                    {end.isError ? <Alert>{messageOf(end.error)}</Alert> : null}
                </div>
            ) : null}
        </section>
    );
}
