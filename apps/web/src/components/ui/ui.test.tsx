import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Alert } from './alert';
import { Button } from './button';
import { Card, CardTitle } from './card';
import { Input, Label, Select, Textarea } from './field';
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
