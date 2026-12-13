import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { Alert } from './alert';
import { Button } from './button';
import { Card, CardTitle } from './card';
import { Input, Label, NumberInput, Select, Textarea, TimeInput, numericText } from './field';
import { Table, TableCell, TableHead, TableRow } from './table';

describe('componentes base no visual do guia (DEV-0201)', () => {
    it('o botão principal vai no destaque; o destrutivo, no perigo; o contorno, no cartão', () => {
        render(
            <>
                <Button>Salvar</Button>
                <Button variant="destructive">Excluir</Button>
                <Button variant="outline">Cancelar</Button>
            </>,
        );

        expect(screen.getByRole('button', { name: 'Salvar' })).toHaveClass(
            'bg-primary',
            'text-primary-foreground',
        );
        expect(screen.getByRole('button', { name: 'Excluir' })).toHaveClass('bg-destructive');
        expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveClass('bg-card', 'text-accent-text');
    });

    it('os campos usam a borda de controle e o anel de foco do tema, e o inválido vai para o perigo', () => {
        render(
            <>
                <Label htmlFor="nome">Nome</Label>
                <Input id="nome" aria-invalid="true" />
                <Textarea aria-label="Observação" />
                <Select aria-label="Tipo" />
            </>,
        );

        const name = screen.getByLabelText('Nome');
        expect(name).toHaveClass(
            'border-input',
            'focus-visible:ring-ring',
            'aria-[invalid=true]:border-destructive',
        );
        expect(screen.getByLabelText('Observação')).toHaveClass('border-input', 'bg-card');
        expect(screen.getByLabelText('Tipo')).toHaveClass('border-input', 'bg-card');
    });

    it('o cartão é claro sobre o fundo e a tabela tem o cabeçalho no apoio', () => {
        render(
            <Card aria-label="Clientes">
                <CardTitle>Clientes</CardTitle>
                <Table>
                    <thead>
                        <tr>
                            <TableHead>Nome</TableHead>
                        </tr>
                    </thead>
                    <tbody>
                        <TableRow>
                            <TableCell>Ana</TableCell>
                        </TableRow>
                    </tbody>
                </Table>
            </Card>,
        );

        expect(screen.getByRole('region', { name: 'Clientes' })).toHaveClass('bg-card', 'rounded-lg');
        expect(screen.getByRole('columnheader', { name: 'Nome' })).toHaveClass('text-muted-foreground');
        expect(screen.getByRole('cell', { name: 'Ana' })).toBeInTheDocument();
    });

    it('o aviso de erro interrompe o leitor de tela; atenção e informação são nota', () => {
        render(
            <>
                <Alert>Não deu para salvar.</Alert>
                <Alert tone="attention">A ficha vence amanhã.</Alert>
                <Alert tone="info">Sem clientes ainda.</Alert>
            </>,
        );

        expect(screen.getByRole('alert')).toHaveTextContent('Não deu para salvar.');
        expect(screen.getByRole('alert')).toHaveClass('text-destructive');
        const notes = screen.getAllByRole('note');
        expect(notes.map((note) => note.textContent)).toEqual([
            'A ficha vence amanhã.',
            'Sem clientes ainda.',
        ]);
        expect(notes[0]).toHaveClass('bg-accent', 'text-accent-foreground');
    });
});

// DEV-0339: o hover e o foco vêm do botão base, e não de cada tela. O jsdom não aplica o CSS do Tailwind, então o teste
// confere as classes; o cursor de mão e o sublinhado do link vêm da camada base, conferida no theme.test.ts.
describe('hover e foco do botão base (DEV-0339)', () => {
    it('o principal e o destrutivo escurecem sob o ponteiro; o contorno e o discreto ganham o destaque suave', () => {
        render(
            <>
                <Button>Salvar</Button>
                <Button variant="destructive">Excluir</Button>
                <Button variant="outline">Cancelar</Button>
                <Button variant="ghost">Voltar</Button>
            </>,
        );

        expect(screen.getByRole('button', { name: 'Salvar' })).toHaveClass('hover:bg-primary-hover');
        expect(screen.getByRole('button', { name: 'Excluir' })).toHaveClass('hover:bg-destructive-hover');
        for (const name of ['Cancelar', 'Voltar']) {
            expect(screen.getByRole('button', { name })).toHaveClass(
                'hover:bg-accent',
                'hover:text-accent-foreground',
            );
        }
    });

    it('o link é sublinhado no destaque como texto e engrossa o sublinhado sob o ponteiro, dentro da frase', () => {
        render(
            <p>
                Ainda não tem conta?{' '}
                <Button variant="link" size="inline">
                    Criar conta
                </Button>
            </p>,
        );

        const link = screen.getByRole('button', { name: 'Criar conta' });
        expect(link).toHaveClass('text-accent-text', 'underline', 'underline-offset-4', 'hover:decoration-2');
        expect(link).toHaveClass('h-auto', 'p-0');
        expect(link).not.toHaveClass('h-10', 'px-5', 'bg-primary');
    });

    it.each([
        ['default', 'Salvar'],
        ['destructive', 'Excluir'],
        ['outline', 'Cancelar'],
        ['ghost', 'Voltar'],
        ['link', 'Criar conta'],
    ] as const)('o %s recebe o foco pelo teclado, com o anel no destaque', async (variant, name) => {
        const user = userEvent.setup();
        render(<Button variant={variant}>{name}</Button>);

        await user.tab();

        const button = screen.getByRole('button', { name });
        expect(button).toHaveFocus();
        expect(button).toHaveClass(
            'focus-visible:ring-2',
            'focus-visible:ring-ring',
            'focus-visible:ring-offset-2',
            'focus-visible:ring-offset-background',
        );
    });

    it('o desabilitado não reage ao ponteiro nem recebe o foco', async () => {
        const user = userEvent.setup();
        render(<Button disabled>Salvar</Button>);

        await user.tab();

        const button = screen.getByRole('button', { name: 'Salvar' });
        expect(button).toBeDisabled();
        expect(button).not.toHaveFocus();
        expect(button).toHaveClass('disabled:pointer-events-none', 'disabled:opacity-50');
    });
});

describe('campos de número e de horário (DEV-0260)', () => {
    function Controlled({ decimal, unit }: { decimal?: boolean; unit?: string }) {
        const [value, setValue] = useState('');
        return (
            <NumberInput
                aria-label="Valor"
                decimal={decimal}
                unit={unit}
                value={value}
                onValueChange={setValue}
            />
        );
    }

    it('o inteiro abre o teclado numérico e descarta letra e separador', async () => {
        const user = userEvent.setup();
        render(<Controlled />);
        const field = screen.getByLabelText('Valor');

        await user.type(field, '1a2,b3.');

        expect(field).toHaveValue('123');
        expect(field).toHaveAttribute('inputmode', 'numeric');
        expect(field).toHaveAttribute('type', 'text');
    });

    it('o decimal aceita um separador só, com vírgula ou ponto, e descarta letra', async () => {
        const user = userEvent.setup();
        render(<Controlled decimal />);
        const field = screen.getByLabelText('Valor');

        await user.type(field, '6x4,5,2');
        expect(field).toHaveValue('64,52');
        expect(field).toHaveAttribute('inputmode', 'decimal');

        await user.clear(field);
        await user.type(field, 'kg12.5');
        expect(field).toHaveValue('12.5');
    });

    it('a letra no meio do número some e o cursor fica onde a pessoa estava', async () => {
        const user = userEvent.setup();
        render(<Controlled decimal />);
        const field = screen.getByLabelText<HTMLInputElement>('Valor');
        await user.type(field, '1250');

        await user.type(field, 'x', { initialSelectionStart: 2, initialSelectionEnd: 2 });

        expect(field).toHaveValue('1250');
        expect(field.selectionStart).toBe(2);
        expect(field.selectionEnd).toBe(2);
        // Seguir digitando continua no mesmo lugar.
        await user.keyboard(',');
        expect(field).toHaveValue('12,50');
    });

    it('a letra colada também some', async () => {
        const user = userEvent.setup();
        render(<Controlled decimal />);
        const field = screen.getByLabelText('Valor');

        await user.click(field);
        await user.paste('1e3 kg');

        expect(field).toHaveValue('13');
    });

    it('a unidade fica dentro do campo, à direita', () => {
        render(<Controlled unit="kg" />);
        const field = screen.getByLabelText('Valor');

        expect(field.parentElement).toHaveAttribute('data-unit', 'kg');
        expect(field.parentElement).toHaveClass(
            'after:absolute',
            'after:right-3',
            'after:text-muted-foreground',
        );
        expect(field).toHaveClass('border-input', 'aria-[invalid=true]:border-destructive');
    });

    it('sem unidade, o campo não tem o espaço dela', () => {
        render(<Controlled />);

        expect(screen.getByLabelText('Valor').parentElement).not.toHaveAttribute('data-unit');
    });

    it('o rótulo que envolve o campo continua sendo o nome dele', () => {
        render(
            <label>
                Peso (kg)
                <NumberInput decimal unit="kg" value="" onValueChange={() => undefined} />
            </label>,
        );

        expect(screen.getByLabelText('Peso (kg)')).toHaveAccessibleName('Peso (kg)');
    });

    it('o texto da unidade vem do CSS com o texto alternativo vazio, fora do nome acessível', () => {
        // O jsdom não calcula o `::after`; o nome acessível no navegador depende desta regra (accname inclui o
        // conteúdo gerado, menos o que tem texto alternativo vazio).
        const css = readFileSync(join(__dirname, '../../index.css'), 'utf8').replace(/\r\n/g, '\n');
        const start = css.indexOf('\n[data-unit]::after {\n');
        expect(start).toBeGreaterThan(-1);
        const rule = css.slice(start, css.indexOf('}', start));

        // A forma sem texto alternativo vem antes, para o navegador que não entende a outra continuar mostrando a unidade.
        expect(rule.indexOf('content: attr(data-unit);')).toBeGreaterThan(-1);
        expect(rule.indexOf("content: attr(data-unit) / '';")).toBeGreaterThan(
            rule.indexOf('content: attr(data-unit);'),
        );
    });

    it('as regras do texto numérico', () => {
        expect(numericText('a1b2', false)).toBe('12');
        expect(numericText('1,5', false)).toBe('15');
        expect(numericText('1,5.2', true)).toBe('1,52');
        expect(numericText('.5', true)).toBe('.5');
        expect(numericText('-3', true)).toBe('3');
        expect(numericText('', true)).toBe('');
    });

    it('o horário usa o campo de hora do navegador, só com horas e minutos', () => {
        render(<TimeInput aria-label="Horário" defaultValue="07:30" />);
        const field = screen.getByLabelText('Horário');

        expect(field).toHaveAttribute('type', 'time');
        expect(field).toHaveAttribute('step', '60');
        expect(field).toHaveValue('07:30');
        expect(field).toHaveClass('border-input');
    });
});
