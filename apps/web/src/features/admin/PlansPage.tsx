import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { NumberInput } from '@/components/ui/field';
import { Table, TableCell, TableHead, TableRow } from '@/components/ui/table';
import { useAuth } from '@/features/auth/authContext';
import { useApiFetch } from '@/features/auth/useApiFetch';
import { messageOf } from '@/features/clients/messages';
import { ApiProblemError } from '@/lib/api';
import { config } from '@/lib/config';

import {
    changePlanCatalog,
    fetchPlanCatalog,
    type PlanCatalog,
    type PlanCatalogChange,
    type PlanCatalogTerms,
} from './adminPlanCatalogApi';
import {
    differences,
    differenceText,
    formOf,
    limitText,
    PLANS,
    priceText,
    toTerms,
    validate,
    type CatalogForm,
    type PlanKey,
} from './planCatalogForm';

const PLAN_CATALOG_KEY = ['admin', 'plan-catalog'];

const WHEN = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
});

/**
 * Os números dos planos do profissional no admin (DEV-0332, FR-77, ADR-021): o catálogo em vigor, a edição com o
 * resumo do que muda antes de salvar e o histórico das trocas. A leitura e a troca são do account-service (DEV-0331);
 * a troca vale sem reiniciar e fica na auditoria, que é o próprio histórico.
 */
export function PlansPage() {
    const apiFetch = useApiFetch();
    const catalog = useQuery({
        queryKey: PLAN_CATALOG_KEY,
        queryFn: () => fetchPlanCatalog(apiFetch, config.accountApiUrl),
        retry: false,
    });

    return (
        <section className="space-y-6">
            <div>
                <p className="text-sm text-muted-foreground">Administração</p>
                <h2 className="text-2xl font-bold">Planos</h2>
                <p className="text-sm text-muted-foreground">
                    Preço por mês e teto de alunos ou pacientes ativos de cada plano do profissional. A
                    mudança vale sem reiniciar e fica no histórico.
                </p>
            </div>
            {catalog.isPending ? <p role="status">Carregando os planos…</p> : null}
            {catalog.isError ? (
                <Alert>Não foi possível carregar os planos: {messageOf(catalog.error)}</Alert>
            ) : null}
            {catalog.data ? (
                <>
                    <CatalogEditor catalog={catalog.data} />
                    <History changes={catalog.data.changes ?? []} />
                </>
            ) : null}
        </section>
    );
}

type Step = 'view' | 'edit' | 'review';

function CatalogEditor({ catalog }: { catalog: PlanCatalog }) {
    const apiFetch = useApiFetch();
    const queryClient = useQueryClient();
    const current = catalog.plans as PlanCatalogTerms;
    const [step, setStep] = useState<Step>('view');
    const [form, setForm] = useState<CatalogForm>(() => formOf(current));
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [formError, setFormError] = useState<string>();
    const [saved, setSaved] = useState(false);

    const next = toTerms(form);
    const changes = step === 'review' ? differences(current, next) : [];

    const save = useMutation({
        mutationFn: () => changePlanCatalog(apiFetch, config.accountApiUrl, next),
        onSuccess: (updated) => {
            queryClient.setQueryData(PLAN_CATALOG_KEY, updated);
            setStep('view');
            setSaved(true);
        },
        onError: (failure) => {
            if (failure instanceof ApiProblemError && Object.keys(failure.fieldErrors).length > 0) {
                // A regra do catálogo recusou um número: volta à edição, com a mensagem da API no campo.
                setErrors(failure.fieldErrors);
                setFormError('Confira os campos destacados.');
                setStep('edit');
            } else {
                setFormError(messageOf(failure));
            }
        },
    });

    const edit = () => {
        setForm(formOf(current));
        setErrors({});
        setFormError(undefined);
        setSaved(false);
        setStep('edit');
    };

    const review = (event: FormEvent) => {
        event.preventDefault();
        const local = validate(form);
        setErrors(local);
        if (Object.keys(local).length > 0) {
            setFormError('Confira os campos destacados.');
            return;
        }
        if (differences(current, toTerms(form)).length === 0) {
            setFormError('Nenhum número mudou.');
            return;
        }
        setFormError(undefined);
        setStep('review');
    };

    const setPlan = (key: PlanKey, change: Partial<CatalogForm[PlanKey]>) =>
        setForm({ ...form, [key]: { ...form[key], ...change } });

    if (step === 'view') {
        return (
            <Card className="space-y-4" aria-label="Catálogo em vigor">
                <CardTitle>Catálogo em vigor</CardTitle>
                {saved ? <p role="status">Números salvos. A mudança já está no histórico.</p> : null}
                <Table aria-label="Catálogo em vigor">
                    <thead>
                        <tr>
                            <TableHead>Plano</TableHead>
                            <TableHead>Preço por mês</TableHead>
                            <TableHead>Alunos ou pacientes ativos</TableHead>
                        </tr>
                    </thead>
                    <tbody>
                        {PLANS.map(({ key, label }) => (
                            <TableRow key={key}>
                                <TableCell>{label}</TableCell>
                                <TableCell>{priceText(current[key].price)}</TableCell>
                                <TableCell>{limitText(current[key].maxActiveClients)}</TableCell>
                            </TableRow>
                        ))}
                    </tbody>
                </Table>
                <Button onClick={edit}>Editar os números</Button>
            </Card>
        );
    }

    if (step === 'review') {
        const priceChanged = changes.some((change) => change.term === 'preço por mês');
        const limitChanged = changes.some((change) => change.term === 'alunos ou pacientes ativos');
        return (
            <Card className="space-y-4" aria-label="Confira antes de salvar">
                <CardTitle>Confira antes de salvar</CardTitle>
                <ul className="list-disc space-y-1 pl-5" aria-label="O que muda">
                    {changes.map((change) => (
                        <li key={`${change.plan}-${change.term}`}>{differenceText(change)}</li>
                    ))}
                </ul>
                {priceChanged ? (
                    <Alert tone="attention">
                        O preço novo vale na próxima cobrança de quem já assina e na hora para quem assinar ou
                        trocar de plano depois.
                    </Alert>
                ) : null}
                {limitChanged ? (
                    <Alert tone="attention">
                        O limite novo de alunos ou pacientes ativos vale na hora para todos os profissionais
                        do plano.
                    </Alert>
                ) : null}
                {formError ? <Alert>{formError}</Alert> : null}
                <div className="flex flex-wrap gap-2">
                    <Button onClick={() => save.mutate()} disabled={save.isPending}>
                        {save.isPending ? 'Salvando…' : 'Salvar'}
                    </Button>
                    <Button
                        variant="ghost"
                        disabled={save.isPending}
                        onClick={() => {
                            setFormError(undefined);
                            setStep('edit');
                        }}
                    >
                        Voltar e editar
                    </Button>
                </div>
            </Card>
        );
    }

    return (
        <Card className="space-y-4" aria-label="Editar os números">
            <CardTitle>Editar os números</CardTitle>
            {formError ? <Alert>{formError}</Alert> : null}
            <form onSubmit={review} className="space-y-4" noValidate>
                {PLANS.map(({ key, label }) => (
                    <fieldset key={key} className="space-y-3 rounded-md border border-border p-4">
                        <legend className="px-1 font-semibold">{label}</legend>
                        <div className="grid gap-3 sm:grid-cols-2">
                            {key === 'start' ? (
                                <div className="space-y-1">
                                    <span className="block text-sm font-medium">Preço por mês</span>
                                    <p className="text-sm text-muted-foreground">
                                        Grátis: o Início não tem preço.
                                    </p>
                                    <FieldError id={`${key}-price-error`} message={errors[`${key}.price`]} />
                                </div>
                            ) : (
                                <div className="space-y-1">
                                    <label className="block space-y-1">
                                        <span className="block text-sm font-medium">Preço por mês (R$)</span>
                                        <NumberInput
                                            decimal
                                            value={form[key].price}
                                            aria-invalid={Boolean(errors[`${key}.price`])}
                                            aria-describedby={
                                                errors[`${key}.price`] ? `${key}-price-error` : undefined
                                            }
                                            onValueChange={(price) => setPlan(key, { price })}
                                        />
                                    </label>
                                    <FieldError id={`${key}-price-error`} message={errors[`${key}.price`]} />
                                </div>
                            )}
                            <div className="space-y-1">
                                <label className="block space-y-1">
                                    <span className="block text-sm font-medium">
                                        Alunos ou pacientes ativos
                                    </span>
                                    <NumberInput
                                        value={form[key].unlimited ? '' : form[key].maxActiveClients}
                                        disabled={form[key].unlimited}
                                        aria-invalid={Boolean(errors[`${key}.maxActiveClients`])}
                                        aria-describedby={
                                            errors[`${key}.maxActiveClients`] ? `${key}-max-error` : undefined
                                        }
                                        onValueChange={(maxActiveClients) =>
                                            setPlan(key, { maxActiveClients })
                                        }
                                    />
                                </label>
                                <label className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={form[key].unlimited}
                                        onChange={(event) =>
                                            setPlan(key, { unlimited: event.target.checked })
                                        }
                                    />
                                    <span className="text-sm">Sem limite</span>
                                </label>
                                <FieldError
                                    id={`${key}-max-error`}
                                    message={errors[`${key}.maxActiveClients`]}
                                />
                            </div>
                        </div>
                    </fieldset>
                ))}
                <div className="flex flex-wrap gap-2">
                    <Button type="submit">Revisar a mudança</Button>
                    <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                            setErrors({});
                            setFormError(undefined);
                            setStep('view');
                        }}
                    >
                        Cancelar
                    </Button>
                </div>
            </form>
        </Card>
    );
}

function FieldError({ id, message }: { id: string; message?: string }) {
    return message ? (
        <span id={id} className="block text-sm text-destructive">
            {message}
        </span>
    ) : null;
}

/**
 * As trocas do catálogo, da auditoria do admin: quando, quem e o que mudou. A tela ordena da mais nova para a mais
 * antiga, como promete. Quem trocou é o `sub` do admin; o account-service não guarda nome de pessoa, então a tela diz
 * "Você" para a própria conta e mostra o começo do id para outro admin.
 */
function History({ changes }: { changes: PlanCatalogChange[] }) {
    const { user } = useAuth();
    const ordered = [...changes].sort(
        (a, b) => Date.parse(b.changedAt ?? '') - Date.parse(a.changedAt ?? ''),
    );
    const who = (adminId: string | undefined) =>
        adminId === user?.subject ? 'Você' : `Outro admin (id ${(adminId ?? '').slice(0, 8)})`;

    return (
        <Card className="space-y-4" aria-label="Histórico das mudanças">
            <CardTitle>Histórico das mudanças</CardTitle>
            <p className="text-sm text-muted-foreground">As 20 últimas, da mais nova para a mais antiga.</p>
            {ordered.length === 0 ? (
                <p>Nenhuma mudança nos números até agora.</p>
            ) : (
                <ol className="space-y-3">
                    {ordered.map((change, index) => {
                        const found =
                            change.previous && change.current
                                ? differences(change.previous, change.current)
                                : [];
                        const when = change.changedAt ? WHEN.format(new Date(change.changedAt)) : '—';
                        return (
                            <li
                                key={`${index}-${change.changedAt}`}
                                className="space-y-1 border-b border-border pb-3 last:border-0"
                            >
                                <p className="text-sm font-semibold">{`${when} · ${who(change.adminId)}`}</p>
                                {found.length > 0 ? (
                                    <ul className="list-disc space-y-1 pl-5 text-sm">
                                        {found.map((difference) => (
                                            <li key={`${difference.plan}-${difference.term}`}>
                                                {differenceText(difference)}
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="text-sm text-muted-foreground">
                                        Sem diferença nos números.
                                    </p>
                                )}
                            </li>
                        );
                    })}
                </ol>
            )}
        </Card>
    );
}
