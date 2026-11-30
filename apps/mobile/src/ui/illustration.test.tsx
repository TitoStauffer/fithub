import { render, screen } from '@testing-library/react-native';

import { ProfileHeader, initials } from '../features/profile/ProfileHeader';
import { EmptyState } from './Feedback';
import { Illustration, type IllustrationName } from './Illustration';
import { chartPoints, LineChart } from './LineChart';

describe('ilustrações dos estados vazios (DEV-0200)', () => {
    it.each<IllustrationName>(['workout', 'meals', 'history', 'assessment', 'links'])(
        'desenha "%s" e fica fora do leitor de tela dentro do estado vazio',
        async (name) => {
            await render(<EmptyState title="Nada ainda" illustration={<Illustration name={name} />} />);

            expect(
                screen.getByTestId(`illustration-${name}`, { includeHiddenElements: true }),
            ).toBeOnTheScreen();
            expect(screen.queryByTestId(`illustration-${name}`)).not.toBeOnTheScreen();
        },
    );
});

describe('gráfico de linha (DEV-0200)', () => {
    it('o maior valor fica em cima, o menor embaixo, e os pontos ocupam a largura', () => {
        const points = chartPoints([10, 30, 20], 200);
        expect(points.map((point) => point.x)).toEqual([0, 100, 200]);
        expect(points[1]!.y).toBeLessThan(points[2]!.y);
        expect(points[2]!.y).toBeLessThan(points[0]!.y);
    });

    it('série reta fica no meio, e um ponto só fica no centro', () => {
        const flat = chartPoints([5, 5], 100);
        expect(flat[0]!.y).toBe(flat[1]!.y);
        expect(chartPoints([5], 100)[0]!.x).toBe(50);
    });

    it('é lido pelo rótulo, como imagem', async () => {
        await render(<LineChart values={[1, 2]} accessibilityLabel="Peso: de 1 para 2 kg" />);
        expect(screen.getByRole('image', { name: 'Peso: de 1 para 2 kg' })).toBeOnTheScreen();
    });
});

describe('topo do perfil (DEV-0200)', () => {
    it('as iniciais vêm do primeiro e do último nome', () => {
        expect(initials('Ana Maria Cliente')).toBe('AC');
        expect(initials('  ana  ')).toBe('A');
        expect(initials('')).toBe('');
    });

    it('mostra as iniciais, o nome, a idade e o objetivo', async () => {
        await render(<ProfileHeader profile={{ name: 'Ana Cliente', age: 35, goal: 'HEALTH' }} />);

        expect(screen.getByLabelText('Ana Cliente, 35 anos, Saúde')).toBeOnTheScreen();
        expect(screen.getByText('AC')).toBeOnTheScreen();
        expect(screen.getByText('35 anos · Saúde')).toBeOnTheScreen();
    });
});
