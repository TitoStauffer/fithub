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

    it('a letra colada também some', async () => {
        const user = userEvent.setup();
        render(<Controlled decimal />);
        const field = screen.getByLabelText('Valor');

        await user.click(field);
        await user.paste('1e3 kg');

        expect(field).toHaveValue('13');
    });

    it('a unidade fica dentro do campo, fora do nome acessível', () => {
        render(<Controlled unit="kg" />);
        const field = screen.getByLabelText('Valor');

        expect(field.parentElement).toHaveAttribute('data-unit', 'kg');
        expect(field.parentElement).toHaveClass('after:content-[attr(data-unit)]');
        expect(field).toHaveAccessibleName('Valor');
        expect(field).toHaveClass('border-input', 'aria-[invalid=true]:border-destructive');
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
