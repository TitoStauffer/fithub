import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Markdown } from './markdown';

const links = { 'termos-de-uso.md': '/termos/' };

function renderMarkdown(source: string) {
    return render(<Markdown source={source} links={links} />);
}

describe('Markdown dos textos legais', () => {
    it('transforma os títulos nos níveis do arquivo', () => {
        renderMarkdown('# Política\n\n## 1. Dados\n\n### Detalhe');
        expect(screen.getByRole('heading', { level: 1, name: 'Política' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: '1. Dados' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 3, name: 'Detalhe' })).toBeInTheDocument();
    });

    it('junta as linhas de um parágrafo e marca o negrito', () => {
        const { container } = renderMarkdown('**Versão:** v5, com\ntexto quebrado.');
        expect(container.querySelector('p')).toHaveTextContent('Versão: v5, com texto quebrado.');
        expect(container.querySelector('strong')).toHaveTextContent('Versão:');
    });

    it('monta a lista aninhada e junta a continuação ao item', () => {
        renderMarkdown(
            '- **Cliente:**\n  - usa o plano grátis, que\n    libera o básico;\n  - assina o Plus.\n- Profissional',
        );
        const [outer] = screen.getAllByRole('list');
        const topItems = within(outer!)
            .getAllByRole('listitem')
            .filter((item) => item.parentElement === outer);
        expect(topItems).toHaveLength(2);
        const inner = within(topItems[0]!).getByRole('list');
        expect(
            within(inner)
                .getAllByRole('listitem')
                .map((item) => item.textContent),
        ).toEqual(['usa o plano grátis, que libera o básico;', 'assina o Plus.']);
    });

    it('monta a tabela com o cabeçalho e as linhas', () => {
        renderMarkdown('| Quem | Dados |\n|---|---|\n| Todos | Nome e e-mail |\n| Cliente | Peso |');
        expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
            'Quem',
            'Dados',
        ]);
        expect(screen.getAllByRole('row')).toHaveLength(3);
        expect(screen.getByRole('cell', { name: 'Nome e e-mail' })).toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Tabela' })).toHaveAttribute('tabindex', '0');
    });

    it('liga o documento que tem página e o link externo', () => {
        renderMarkdown('Veja os [termos](termos-de-uso.md#5) e o [site](https://exemplo.com.br).');
        expect(screen.getByRole('link', { name: 'termos' })).toHaveAttribute('href', '/termos/#5');
        expect(screen.getByRole('link', { name: 'site' })).toHaveAttribute('href', 'https://exemplo.com.br');
    });

    it('liga o e-mail do link mailto:', () => {
        renderMarkdown('Escreva para o [suporte](mailto:suporte@exemplo.com.br).');
        expect(screen.getByRole('link', { name: 'suporte' })).toHaveAttribute(
            'href',
            'mailto:suporte@exemplo.com.br',
        );
    });

    it('deixa como texto o documento sem página e o link de esquema perigoso', () => {
        const { container } = renderMarkdown(
            'O [termo](termo-de-consentimento.md) e o [x](javascript:alert(1)).',
        );
        expect(container.querySelectorAll('a')).toHaveLength(0);
        expect(container).toHaveTextContent('O termo e o x');
    });

    it('mostra o código como texto', () => {
        const { container } = renderMarkdown('Use `<script>`.');
        expect(container.querySelector('code')).toHaveTextContent('<script>');
        expect(container.querySelector('script')).toBeNull();
    });
});
