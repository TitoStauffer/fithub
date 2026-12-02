import { render, screen, userEvent } from '@testing-library/react-native';

import { colors } from '@fithub/design-tokens';
import { SectionTabs } from './SectionTabs';

const ITEMS = [
    { key: 'today', label: 'Hoje' },
    { key: 'history', label: 'Histórico' },
] as const;

// DEV-0249: abas no topo de uma tela, anunciadas como abas e com o estado de selecionada.
it('cada seção é uma aba, e só a escolhida está selecionada, com o rótulo no destaque', async () => {
    await render(<SectionTabs label="Seções" items={ITEMS} selected="history" onSelect={jest.fn()} />);

    expect(screen.getByRole('tab', { name: 'Histórico', selected: true })).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: 'Hoje', selected: false })).toBeOnTheScreen();
    expect(screen.getByText('Histórico')).toHaveStyle({ color: colors.accentText });
    expect(screen.getByText('Hoje')).toHaveStyle({ color: colors.textSecondary });
});

it('tocar numa aba avisa qual foi escolhida', async () => {
    const user = userEvent.setup();
    const onSelect = jest.fn();
    await render(<SectionTabs label="Seções" items={ITEMS} selected="today" onSelect={onSelect} />);

    await user.press(screen.getByRole('tab', { name: 'Histórico' }));

    expect(onSelect).toHaveBeenCalledWith('history');
});
