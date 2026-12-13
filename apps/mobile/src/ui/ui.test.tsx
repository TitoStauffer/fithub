import { colors, fontFamily, textStyles } from '@fithub/design-tokens';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { StyleSheet, View } from 'react-native';

import {
    Alert,
    Badge,
    Button,
    Card,
    Choices,
    EmptyState,
    Field,
    ListItem,
    Screen,
    ScreenFooter,
    Skeleton,
    Text,
} from '.';
import { BackButton } from './Button';
import { fontFaces } from './theme';

describe('Text', () => {
    it('usa a variante da escala na face da Plus Jakarta Sans do peso dela', async () => {
        await render(<Text variant="title">Treino de hoje</Text>);

        expect(screen.getByText('Treino de hoje')).toHaveStyle({
            fontSize: textStyles.title.fontSize,
            lineHeight: textStyles.title.lineHeight,
            fontFamily: fontFaces[textStyles.title.fontWeight],
            color: colors.text,
        });
    });

    it('é corpo na cor do texto por padrão, e a cor vem do papel', async () => {
        await render(
            <>
                <Text>Corpo</Text>
                <Text color="accentText">Link</Text>
            </>,
        );

        expect(screen.getByText('Corpo')).toHaveStyle({
            fontSize: textStyles.body.fontSize,
            color: colors.text,
        });
        expect(screen.getByText('Link')).toHaveStyle({ color: colors.accentText });
    });

    it('número que muda usa algarismos de largura fixa', async () => {
        await render(<Text tabular>01:30</Text>);

        expect(screen.getByText('01:30')).toHaveStyle({ fontVariant: ['tabular-nums'] });
    });

    it('as faces carregadas são da Plus Jakarta Sans, uma por peso da escala', () => {
        const weights = new Set(Object.values(textStyles).map((style) => style.fontWeight));
        for (const weight of weights) {
            expect(fontFaces[weight]).toMatch(new RegExp(`^${fontFamily.replace(/ /g, '')}_${weight}`));
        }
    });

    it('o alerta é anunciado e usa a cor de perigo', async () => {
        await render(<Alert>Não deu para salvar.</Alert>);

        expect(screen.getByRole('alert')).toHaveTextContent('Não deu para salvar.');
        expect(screen.getByRole('alert')).toHaveStyle({ color: colors.danger });
    });
});

describe('Button', () => {
    it('é um botão com o rótulo e chama a ação no toque', async () => {
        const onPress = jest.fn();
        await render(<Button onPress={onPress}>Salvar</Button>);

        await userEvent.press(screen.getByRole('button', { name: 'Salvar' }));

        expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('desabilitado, anuncia o estado e não chama a ação', async () => {
        const onPress = jest.fn();
        await render(
            <Button onPress={onPress} disabled>
                Salvar
            </Button>,
        );

        const button = screen.getByRole('button', { name: 'Salvar' });
        expect(button).toBeDisabled();
        await userEvent.press(button);
        expect(onPress).not.toHaveBeenCalled();
    });

    it.each([
        ['primary', colors.accent, colors.onAccent],
        ['secondary', colors.surface, colors.accentText],
        ['destructive', colors.danger, colors.onDanger],
        ['quiet', 'transparent', colors.accentText],
    ] as const)('a variante %s usa o fundo e o texto do papel dela', async (variant, background, label) => {
        await render(
            <Button variant={variant} onPress={() => undefined}>
                Ação
            </Button>,
        );

        expect(screen.getByRole('button', { name: 'Ação' })).toHaveStyle({ backgroundColor: background });
        expect(screen.getByText('Ação')).toHaveStyle({ color: label });
    });

    it('tem a área mínima de toque', async () => {
        await render(<Button onPress={() => undefined}>Ok</Button>);

        expect(screen.getByRole('button', { name: 'Ok' })).toHaveStyle({ minHeight: 44 });
    });
});

describe('Field', () => {
    it('liga o rótulo ao campo e repassa o que é digitado', async () => {
        const onChangeText = jest.fn();
        await render(<Field label="Nome" value="" onChangeText={onChangeText} />);

        await userEvent.type(screen.getByLabelText('Nome'), 'Ana');

        // Campo controlado com valor vazio: cada letra chega sozinha.
        expect(onChangeText.mock.calls.map(([text]) => text)).toEqual(['A', 'n', 'a']);
    });

    it('com erro, mostra a mensagem, a liga ao campo e pinta a borda de perigo', async () => {
        await render(<Field label="Nome" value="" error="Informe o nome." />);

        const input = screen.getByLabelText('Nome');
        expect(screen.getByText('Informe o nome.')).toBeOnTheScreen();
        expect(input.props.accessibilityHint).toBe('Informe o nome.');
        expect(input).toHaveStyle({ borderColor: colors.danger });
    });

    it('sem erro, não mostra mensagem nem borda de perigo', async () => {
        await render(<Field label="Nome" value="" />);

        expect(screen.getByLabelText('Nome')).toHaveStyle({ borderColor: colors.controlBorder });
        expect(screen.getByLabelText('Nome').props.accessibilityHint).toBeUndefined();
    });

    it('em foco, mostra o anel no destaque e ainda avisa quem passou onFocus e onBlur', async () => {
        const onFocus = jest.fn();
        const onBlur = jest.fn();
        await render(<Field label="Nome" value="" onFocus={onFocus} onBlur={onBlur} />);
        const input = screen.getByLabelText('Nome');

        await userEvent.type(input, 'A');

        expect(onFocus).toHaveBeenCalled();
        expect(onBlur).toHaveBeenCalled();
        expect(input).toHaveStyle({ borderColor: colors.controlBorder });
    });

    it('enquanto em foco, a borda é a do destaque', async () => {
        await render(<Field label="Nome" value="" />);
        const input = screen.getByLabelText('Nome');

        await fireEvent(input, 'focus');

        expect(input).toHaveStyle({ borderColor: colors.accent, borderWidth: 2 });
    });
});

describe('Choices', () => {
    const options = [
        { value: 'a', label: 'Manhã' },
        { value: 'b', label: 'Tarde' },
    ];

    it('cada opção é uma caixa de seleção com o estado marcado e o toque avisa a opção', async () => {
        const onToggle = jest.fn();
        await render(<Choices label="Período" options={options} selected={['a']} onToggle={onToggle} />);

        expect(screen.getByRole('checkbox', { name: 'Manhã' })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: 'Tarde' })).not.toBeChecked();
        await userEvent.press(screen.getByRole('checkbox', { name: 'Tarde' }));
        expect(onToggle).toHaveBeenCalledWith('b');
    });

    it('a opção marcada tem a marca, além da cor, e o destaque suave', async () => {
        await render(
            <Choices label="Período" options={options} selected={['a']} onToggle={() => undefined} />,
        );

        expect(screen.getAllByTestId('choice-check', { includeHiddenElements: true })).toHaveLength(1);
        expect(screen.getByRole('checkbox', { name: 'Manhã' })).toHaveStyle({
            backgroundColor: colors.accentSoft,
        });
        expect(screen.getByRole('checkbox', { name: 'Tarde' })).toHaveStyle({
            backgroundColor: colors.surface,
        });
    });

    it('o grupo tem o rótulo e mostra o erro', async () => {
        await render(
            <Choices
                label="Período"
                options={options}
                selected={[]}
                onToggle={() => undefined}
                error="Escolha um período."
            />,
        );

        expect(screen.getByLabelText('Período')).toBeOnTheScreen();
        expect(screen.getByText('Escolha um período.')).toHaveStyle({ color: colors.danger });
        expect(screen.queryByTestId('choice-check', { includeHiddenElements: true })).not.toBeOnTheScreen();
    });
});

/** A tela dentro de uma pilha do React Navigation, como nas abas (DEV-0196). */
function inStack(children: React.ReactNode) {
    const Stack = createNativeStackNavigator();
    return (
        <NavigationContainer>
            <Stack.Navigator>
                <Stack.Screen name="Tela" options={{ title: 'Título da pilha' }}>
                    {() => children}
                </Stack.Screen>
            </Stack.Navigator>
        </NavigationContainer>
    );
}

/** Títulos dos cabeçalhos: no Jest, o cabeçalho nativo guarda o título como propriedade. */
function headerTitles(): string[] {
    return [...JSON.stringify(screen.toJSON()).matchAll(/"title":"([^"]*)"/g)].map(
        ([, title]) => title ?? '',
    );
}

describe('Screen e BackButton dentro das abas (DEV-0196)', () => {
    it('na pilha, o título vai para o cabeçalho do navegador e não se repete na tela', async () => {
        await render(
            inStack(
                <Screen title="Minha ficha">
                    <Text>Conteúdo</Text>
                </Screen>,
            ),
        );

        expect(await screen.findByText('Conteúdo')).toBeOnTheScreen();
        await waitFor(() => expect(headerTitles()).toContain('Minha ficha'));
        expect(screen.queryByRole('header', { name: 'Minha ficha' })).not.toBeOnTheScreen();
    });

    it('na pilha, sem título, o cabeçalho fica com o título da rota', async () => {
        await render(
            inStack(
                <Screen>
                    <Text>Carregando</Text>
                </Screen>,
            ),
        );

        expect(await screen.findByText('Carregando')).toBeOnTheScreen();
        expect(headerTitles()).toContain('Título da pilha');
    });

    it('na pilha, o "Voltar" some: vale a seta e o gesto do sistema', async () => {
        await render(
            inStack(
                <Screen>
                    <BackButton onPress={() => undefined} />
                </Screen>,
            ),
        );

        await screen.findByTestId('screen-in-stack');
        expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeOnTheScreen();
    });

    it('fora da pilha, o "Voltar" aparece e chama a ação, com o rótulo pedido', async () => {
        const onPress = jest.fn();
        await render(<BackButton onPress={onPress} label="Voltar ao histórico" />);

        await userEvent.press(screen.getByRole('button', { name: 'Voltar ao histórico' }));
        expect(onPress).toHaveBeenCalledTimes(1);
    });
});

// DEV-0339: no iPhone, a tela curta quicava ao arrastar. A rolagem só acontece quando o conteúdo passa da altura.
describe('Screen: rolagem só quando precisa (DEV-0339)', () => {
    it('fora da pilha, a tela curta não quica e o conteúdo ocupa a altura da tela', async () => {
        await render(
            <Screen title="Entrar">
                <Text>Pouco conteúdo</Text>
            </Screen>,
        );

        const scroll = screen.getByTestId('screen');
        expect(scroll.props.alwaysBounceVertical).toBe(false);
        expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
        expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({ flexGrow: 1 });
    });

    it('na pilha, a tela curta não quica e o conteúdo não estica até a altura, por causa do recuo do cabeçalho', async () => {
        await render(
            inStack(
                <Screen>
                    <Text>Pouco conteúdo</Text>
                </Screen>,
            ),
        );

        const scroll = await screen.findByTestId('screen-in-stack');
        expect(scroll.props.alwaysBounceVertical).toBe(false);
        expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
        expect(scroll.props.contentInsetAdjustmentBehavior).toBe('automatic');
        expect(StyleSheet.flatten(scroll.props.contentContainerStyle).flexGrow).toBeUndefined();
    });
});

describe('Screen', () => {
    it('tem o fundo areia, o título como cabeçalho e o conteúdo', async () => {
        await render(
            <Screen title="Minha ficha">
                <Text>Conteúdo</Text>
            </Screen>,
        );

        expect(screen.getByRole('header', { name: 'Minha ficha' })).toBeOnTheScreen();
        expect(screen.getByText('Conteúdo')).toBeOnTheScreen();
        expect(screen.getByRole('header', { name: 'Minha ficha' })).toHaveStyle({
            fontSize: textStyles.title.fontSize,
        });
    });

    it('sem título, não tem cabeçalho', async () => {
        await render(
            <Screen>
                <Text>Só conteúdo</Text>
            </Screen>,
        );

        expect(screen.queryByRole('header')).not.toBeOnTheScreen();
    });

    it('mostra no fim o rodapé do provedor', async () => {
        await render(
            <ScreenFooter value={<Text>Rodapé</Text>}>
                <Screen title="Tela">
                    <Text>Conteúdo</Text>
                </Screen>
            </ScreenFooter>,
        );

        expect(screen.getByText('Rodapé')).toBeOnTheScreen();
    });
});

describe('Card e ListItem', () => {
    it('o cartão repassa o rótulo de acessibilidade e usa a cor do cartão', async () => {
        await render(
            <Card accessibilityLabel="Treino" testID="card">
                <Text>Dentro</Text>
            </Card>,
        );

        expect(screen.getByLabelText('Treino')).toBeOnTheScreen();
        expect(screen.getByTestId('card')).toHaveStyle({ backgroundColor: colors.surface });
    });

    it('o item é um botão com título e apoio no nome e abre no toque', async () => {
        const onPress = jest.fn();
        await render(<ListItem title="Histórico" subtitle="12 treinos" onPress={onPress} />);

        await userEvent.press(screen.getByRole('button', { name: 'Histórico, 12 treinos' }));

        expect(onPress).toHaveBeenCalledTimes(1);
        expect(screen.getByText('12 treinos')).toHaveStyle({ color: colors.textSecondary });
    });

    it('sem apoio, o nome é só o título; com divisor, tem a linha de cima', async () => {
        await render(
            <View>
                <ListItem title="Recordes" onPress={() => undefined} />
                <ListItem title="Minha ficha" onPress={() => undefined} divider />
            </View>,
        );

        expect(screen.getByRole('button', { name: 'Recordes' })).not.toHaveStyle({
            borderTopColor: colors.divider,
        });
        expect(screen.getByRole('button', { name: 'Minha ficha' })).toHaveStyle({
            borderTopColor: colors.divider,
        });
    });
});

describe('Badge', () => {
    it('a etiqueta de destaque usa o destaque suave e o texto sobre ele', async () => {
        await render(<Badge>Vencida</Badge>);

        expect(screen.getByText('Vencida')).toHaveStyle({ color: colors.onAccentSoft });
    });

    it('a neutra usa o texto de apoio', async () => {
        await render(<Badge tone="neutral">Rascunho</Badge>);

        expect(screen.getByText('Rascunho')).toHaveStyle({ color: colors.textSecondary });
    });
});

describe('EmptyState', () => {
    it('tem o título como cabeçalho, a mensagem e a ação principal', async () => {
        const onPress = jest.fn();
        await render(
            <EmptyState
                title="Sem ficha ainda"
                message="Quando seu personal publicar, ela aparece aqui."
                action={{ label: 'Montar minha ficha', onPress }}
            />,
        );

        expect(screen.getByRole('header', { name: 'Sem ficha ainda' })).toBeOnTheScreen();
        expect(screen.getByText('Quando seu personal publicar, ela aparece aqui.')).toBeOnTheScreen();
        await userEvent.press(screen.getByRole('button', { name: 'Montar minha ficha' }));
        expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('a ilustração fica fora do leitor de tela', async () => {
        await render(<EmptyState title="Vazio" illustration={<Text>desenho</Text>} />);

        expect(screen.queryByText('desenho')).not.toBeOnTheScreen();
        expect(screen.getByText('desenho', { includeHiddenElements: true })).toBeOnTheScreen();
        expect(screen.queryByRole('button')).not.toBeOnTheScreen();
    });
});

describe('Skeleton', () => {
    it('fica fora do leitor de tela e ocupa as linhas pedidas', async () => {
        await render(<Skeleton lines={2} />);

        expect(screen.queryByTestId('skeleton')).not.toBeOnTheScreen();
        expect(screen.getByTestId('skeleton', { includeHiddenElements: true })).toHaveStyle({
            height: textStyles.body.lineHeight * 2,
        });
    });
});
