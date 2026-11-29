import { ScrollView } from 'react-native';
import 'react-native-svg';

// Área segura sem aparelho: o mock da própria biblioteca dá margens zero e dispensa o provedor nos testes (DEV-0195).
jest.mock(
    'react-native-safe-area-context',
    () => jest.requireActual<{ default: unknown }>('react-native-safe-area-context/jest/mock').default,
);

// O React Native só carrega o ScrollView no primeiro uso, e o SVG dos ícones é grande: sem cache (como no CI), a
// transformação deles caía no tempo do primeiro teste de cada arquivo. Carregados aqui, ficam fora desse tempo.
void ScrollView;
