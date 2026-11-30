import { changeText, chartCoordinates, decimal, HEIGHT, WIDTH, type ChartPoint } from './chartGeometry';

/**
 * Gráfico de linha da evolução (DEV-0094), no visual do app (DEV-0217): a linha no destaque, a área suave no destaque
 * suave e o último ponto marcado, com o valor atual e a variação no período escritos em cima. O desenho é decorativo
 * para o leitor de tela: a tabela logo abaixo traz os mesmos valores.
 */
export function LineChart({ title, unit, points }: { title: string; unit: string; points: ChartPoint[] }) {
    const coordinates = chartCoordinates(points);
    const first = coordinates[0];
    const last = coordinates[coordinates.length - 1];
    const line = coordinates.map(({ x, y }) => `${x},${y}`).join(' ');
    const change = changeText(points, unit);
    const current = points[points.length - 1]?.value;
    return (
        <figure className="space-y-2">
            {current !== undefined ? (
                <p className="text-lg font-bold">
                    {decimal(current)} {unit}
                    {change ? (
                        <span className="ml-2 text-sm font-normal text-muted-foreground">
                            ({change} no período)
                        </span>
                    ) : null}
                </p>
            ) : null}
            <svg
                aria-hidden="true"
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                className="h-32 w-full max-w-md rounded-md border border-border bg-card"
            >
                {first && last && coordinates.length > 1 ? (
                    <polygon
                        data-testid="chart-area"
                        className="fill-accent"
                        points={`${line} ${last.x},${HEIGHT} ${first.x},${HEIGHT}`}
                    />
                ) : null}
                <polyline
                    data-testid="chart-line"
                    fill="none"
                    className="stroke-primary"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    points={line}
                />
                {last ? (
                    <circle data-testid="chart-last" className="fill-primary" cx={last.x} cy={last.y} r="4" />
                ) : null}
            </svg>
            <table className="text-sm">
                <caption className="text-left font-semibold">{title}</caption>
                <thead>
                    <tr>
                        <th scope="col" className="pr-4">
                            Data
                        </th>
                        <th scope="col">Valor ({unit})</th>
                    </tr>
                </thead>
                <tbody>
                    {points.map((point, index) => (
                        <tr key={index} className="border-t border-border">
                            <td className="py-1 pr-4">{point.label}</td>
                            <td className="py-1">{point.value.toLocaleString('pt-BR')}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </figure>
    );
}
