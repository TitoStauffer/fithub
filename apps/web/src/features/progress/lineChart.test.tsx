import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { changeText } from './chartGeometry';
import { LineChart } from './LineChart';

const POINTS = [
    { label: '01/10', value: 40 },
    { label: '15/10', value: 41 },
    { label: '01/11', value: 42.5 },
];

describe('gráfico de linha no visual do app (DEV-0217)', () => {
    it('mostra o valor atual e a variação no período, com a área e o último ponto', () => {
        render(<LineChart title="Supino reto" unit="kg" points={POINTS} />);

        expect(screen.getByText('42,5 kg', { exact: false })).toBeInTheDocument();
        expect(screen.getByText('(+2,5 kg no período)')).toBeInTheDocument();
        expect(screen.getByTestId('chart-line')).toHaveClass('stroke-primary');
        expect(screen.getByTestId('chart-area')).toHaveClass('fill-accent');
        expect(screen.getByTestId('chart-last')).toHaveClass('fill-primary');
        // A tabela continua com os mesmos valores, para o leitor de tela.
        expect(screen.getByRole('table', { name: 'Supino reto' })).toBeInTheDocument();
    });

    it('a queda vem com o sinal de menos, e sem variação não há sinal', () => {
        expect(
            changeText(
                [
                    { label: 'a', value: 72.5 },
                    { label: 'b', value: 70.7 },
                ],
                'kg',
            ),
        ).toBe('−1,8 kg');
        expect(
            changeText(
                [
                    { label: 'a', value: 70 },
                    { label: 'b', value: 70 },
                ],
                'kg',
            ),
        ).toBe('0 kg');
    });

    it('com um ponto só não há variação nem área', () => {
        render(<LineChart title="Peso" unit="kg" points={[{ label: '01/11', value: 70 }]} />);

        expect(changeText([{ label: 'a', value: 70 }], 'kg')).toBeUndefined();
        expect(screen.queryByText(/no período/)).not.toBeInTheDocument();
        expect(screen.queryByTestId('chart-area')).not.toBeInTheDocument();
        expect(screen.getByTestId('chart-last')).toBeInTheDocument();
    });
});
