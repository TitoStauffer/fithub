import type { ChangeEvent, ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/** Classes comuns dos campos (DEV-0201): fundo do cartão, borda de controle, canto de 8 e o anel de foco no destaque. */
const fieldClass =
    'w-full rounded-sm border border-input bg-card px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive';

export function Input({ className, ...props }: ComponentProps<'input'>) {
    return <input className={cn(fieldClass, 'h-10', className)} {...props} />;
}

/**
 * Deixa no texto só os dígitos e, no campo decimal, o primeiro separador (vírgula ou ponto) (DEV-0260).
 * A letra digitada ou colada some antes de chegar ao formulário.
 */
export function numericText(text: string, decimal: boolean): string {
    let separator = false;
    let result = '';
    for (const char of text) {
        if (char >= '0' && char <= '9') {
            result += char;
        } else if (decimal && !separator && (char === ',' || char === '.')) {
            separator = true;
            result += char;
        }
    }
    return result;
}

type NumberInputProps = Omit<ComponentProps<'input'>, 'type' | 'inputMode' | 'onChange'> & {
    /** Aceita fração, com vírgula ou ponto; sem isso, só número inteiro. */
    decimal?: boolean;
    /** Unidade escrita dentro do campo, à direita (g, kg, reps, s). */
    unit?: string;
    /** Recebe o texto já sem letra. */
    onValueChange: (value: string) => void;
};

/**
 * Campo numérico (DEV-0260): abre o teclado numérico no celular, não aceita letra e mostra a unidade dentro do
 * campo. O texto continua texto, para a vírgula decimal e o campo vazio chegarem como a pessoa escreveu.
 */
export function NumberInput({
    decimal = false,
    unit,
    className,
    style,
    onValueChange,
    ...props
}: NumberInputProps) {
    const change = (event: ChangeEvent<HTMLInputElement>) => {
        const input = event.target;
        const typed = input.value;
        const clean = numericText(typed, decimal);
        if (clean !== typed) {
            // O React devolve o texto sem a letra e o cursor iria para o fim: ele volta para onde a pessoa estava.
            const caret = numericText(typed.slice(0, input.selectionStart ?? typed.length), decimal).length;
            queueMicrotask(() => input.setSelectionRange(caret, caret));
        }
        onValueChange(clean);
    };

    return (
        // A unidade vem do CSS: o texto é a regra `[data-unit]::after` do index.css, com o texto alternativo vazio, para
        // não entrar no nome acessível, que continua o do rótulo; aqui fica só a posição.
        <span
            data-unit={unit}
            className={cn(
                'relative block w-full',
                unit &&
                    'after:pointer-events-none after:absolute after:inset-y-0 after:right-3 after:flex after:items-center after:text-sm after:text-muted-foreground',
                className,
            )}
        >
            <input
                type="text"
                inputMode={decimal ? 'decimal' : 'numeric'}
                autoComplete="off"
                className={cn(fieldClass, 'h-10')}
                style={unit ? { paddingRight: `calc(${unit.length}ch + 1.25rem)`, ...style } : style}
                onChange={change}
                {...props}
            />
        </span>
    );
}

/** Horário (DEV-0260): o campo de hora do navegador, só HH:MM (sem segundos). */
export function TimeInput(props: Omit<ComponentProps<'input'>, 'type' | 'step'>) {
    return <Input type="time" step={60} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
    return <textarea className={cn(fieldClass, 'min-h-20', className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
    return <select className={cn(fieldClass, 'h-10', className)} {...props} />;
}

/** Rótulo do campo, no texto forte. */
export function Label({ className, ...props }: ComponentProps<'label'>) {
    // O rótulo recebe o `htmlFor` (ou envolve o campo) de quem o usa.
    return <label className={cn('text-sm font-semibold text-foreground', className)} {...props} />;
}
