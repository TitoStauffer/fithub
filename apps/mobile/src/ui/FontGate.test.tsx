import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { FontGate } from './FontGate';

const mockUseFonts = jest.fn<[boolean, Error | null], [Record<string, unknown>]>();
jest.mock('expo-font', () => ({
    useFonts: (fonts: Record<string, unknown>) => mockUseFonts(fonts),
}));

const app = (
    <FontGate>
        <Text>Tela do app</Text>
    </FontGate>
);

describe('FontGate', () => {
    beforeEach(() => mockUseFonts.mockReset());

    it('enquanto a fonte carrega, segura a tela no fundo areia', async () => {
        mockUseFonts.mockReturnValue([false, null]);
        await render(app);

        expect(screen.queryByText('Tela do app')).not.toBeOnTheScreen();
        expect(screen.getByTestId('font-gate')).toBeOnTheScreen();
    });

    it('com a fonte carregada, mostra o app', async () => {
        mockUseFonts.mockReturnValue([true, null]);
        await render(app);

        expect(screen.getByText('Tela do app')).toBeOnTheScreen();
        expect(screen.queryByTestId('font-gate')).not.toBeOnTheScreen();
    });

    it('se a fonte não carregar, abre o app com a fonte do sistema', async () => {
        mockUseFonts.mockReturnValue([false, new Error('sem rede')]);
        await render(app);

        expect(screen.getByText('Tela do app')).toBeOnTheScreen();
    });

    it('carrega as quatro faces da escala, com os nomes que o texto usa', async () => {
        mockUseFonts.mockReturnValue([true, null]);
        await render(app);

        expect(Object.keys(mockUseFonts.mock.calls[0]![0]).sort()).toEqual([
            'PlusJakartaSans_400Regular',
            'PlusJakartaSans_500Medium',
            'PlusJakartaSans_600SemiBold',
            'PlusJakartaSans_700Bold',
        ]);
    });
});
