import { macroShares, targetsInput, type DayTotals, type TargetsForm } from './mealPlanForm';

const KCAL = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const GRAMS = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const PERCENT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

const RADIUS = 60;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** "faltam 120 kcal", "30 kcal acima da meta" ou "meta atingida", no mesmo arredondamento que a tela mostra. */
function remaining(
    total: number,
    target: number,
    unit: string,
    digits: number,
    format: Intl.NumberFormat,
): string {
    const scale = 10 ** digits;
    const diff = Math.round((target - total) * scale) / scale;
    if (diff === 0) return 'meta atingida';
    return diff > 0
        ? `faltam ${format.format(diff)} ${unit}`
        : `${format.format(-diff)} ${unit} acima da meta`;
}

/**
 * Total do dia ao lado das refeições (DEV-0262): a rosca com a parte da proteína, do carboidrato e da gordura nas
 * calorias, as calorias no centro e, na legenda, as gramas e o percentual escritos (o número não fica só na cor).
 * Com meta, diz o quanto falta para cada uma. Atualiza a cada mudança no plano.
 */
export function DaySummary({
    totals,
    targets,
    failed = false,
}: {
    totals: DayTotals;
    targets: TargetsForm;
    /** A leitura de algum alimento falhou: o total fica incompleto e a tela diz isso. */
    failed?: boolean;
}) {
    const goal = targetsInput(targets);
    const shares = macroShares(totals);
    // Classes escritas por inteiro, para o Tailwind gerá-las; três luminosidades diferentes, além da cor.
    const slices = [
        {
            key: 'protein',
            name: 'Proteína',
            grams: totals.proteinG,
            pct: shares.protein,
            stroke: 'stroke-primary',
            swatch: 'bg-primary',
            target: goal?.proteinG,
        },
        {
            key: 'carbs',
            name: 'Carboidrato',
            grams: totals.carbsG,
            pct: shares.carbs,
            stroke: 'stroke-muted-foreground',
            swatch: 'bg-muted-foreground',
            target: goal?.carbsG,
        },
        {
            key: 'fat',
            name: 'Gordura',
            grams: totals.fatG,
            pct: shares.fat,
            stroke: 'stroke-foreground',
            swatch: 'bg-foreground',
            target: goal?.fatG,
        },
    ];
    const kcalText = KCAL.format(totals.kcal);
    const label =
        `${slices.map((slice) => `${slice.name} ${PERCENT.format(slice.pct)}%`).join(', ')}; ${kcalText} kcal` +
        (goal?.kcal ? ` de ${KCAL.format(goal.kcal)}` : '');
    const starts = slices.map((_, index) =>
        slices.slice(0, index).reduce((sum, slice) => sum + (slice.pct / 100) * CIRCUMFERENCE, 0),
    );

    return (
        <aside
            aria-label="Total do dia"
            className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5 lg:sticky lg:top-4"
        >
            <h4 className="text-lg font-bold">Total do dia</h4>
            {/* Sem todos os alimentos, a tela não afirma o total: diz que carrega ou que não carregou. */}
            {!totals.complete && failed ? (
                <p role="alert" className="text-sm text-destructive">
                    Não foi possível carregar todos os alimentos: o total está incompleto.
                </p>
            ) : null}
            {!totals.complete && !failed ? (
                <p role="status" className="text-sm text-muted-foreground">
                    Carregando os alimentos para somar…
                </p>
            ) : null}
            <div className="flex justify-center">
                <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label={label}>
                    <g transform="rotate(-90 90 90)" fill="none" strokeWidth="22">
                        <circle cx="90" cy="90" r={RADIUS} className="stroke-border" />
                        {slices.map((slice, index) => {
                            const length = (slice.pct / 100) * CIRCUMFERENCE;
                            return (
                                <circle
                                    key={slice.key}
                                    data-slice={slice.key}
                                    cx="90"
                                    cy="90"
                                    r={RADIUS}
                                    className={slice.stroke}
                                    strokeDasharray={`${length} ${CIRCUMFERENCE - length}`}
                                    strokeDashoffset={-(starts[index] ?? 0)}
                                />
                            );
                        })}
                    </g>
                    <text x="90" y="88" textAnchor="middle" className="fill-foreground text-2xl font-bold">
                        {kcalText}
                    </text>
                    <text x="90" y="110" textAnchor="middle" className="fill-muted-foreground text-sm">
                        {goal?.kcal ? `de ${KCAL.format(goal.kcal)} kcal` : 'kcal'}
                    </text>
                </svg>
            </div>
            <ul aria-label="Macros do dia" className="flex flex-col gap-2">
                {slices.map((slice) => (
                    <li key={slice.key} className="flex items-center gap-2">
                        <span aria-hidden="true" className={`h-3.5 w-3.5 rounded-sm ${slice.swatch}`} />
                        <span className="flex-1 font-semibold">{slice.name}</span>
                        <span className="text-sm">
                            {GRAMS.format(slice.grams)} g
                            {slice.target ? ` de ${GRAMS.format(slice.target)} g` : ''}
                        </span>
                        <span className="w-12 text-right text-sm text-muted-foreground">
                            {PERCENT.format(slice.pct)}%
                        </span>
                    </li>
                ))}
            </ul>
            {goal && !totals.complete ? (
                <p className="text-sm text-muted-foreground">
                    O quanto falta para a meta aparece com o total completo.
                </p>
            ) : null}
            {goal && totals.complete ? (
                <ul
                    aria-label="Metas do dia"
                    className="space-y-1 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground"
                >
                    {goal.kcal ? (
                        <li>Calorias: {remaining(totals.kcal, goal.kcal, 'kcal', 0, KCAL)}</li>
                    ) : null}
                    {slices
                        .filter((slice) => slice.target)
                        .map((slice) => (
                            <li key={slice.key}>
                                {slice.name}: {remaining(slice.grams, slice.target ?? 0, 'g', 1, GRAMS)}
                            </li>
                        ))}
                </ul>
            ) : null}
            {!goal ? (
                <p className="text-sm text-muted-foreground">
                    Sem meta definida: o total do dia não tem com o que comparar.
                </p>
            ) : null}
        </aside>
    );
}
