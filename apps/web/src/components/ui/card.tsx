import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/** Cartão claro sobre o fundo areia, sem sombra, com o canto de 18 do guia (DEV-0201). */
export function Card({ className, ...props }: ComponentProps<'section'>) {
    return (
        <section
            className={cn('rounded-lg border border-border bg-card p-6 text-card-foreground', className)}
            {...props}
        />
    );
}

/** Título do cartão, no subtítulo da escala (18, seminegrito). */
export function CardTitle({ className, ...props }: ComponentProps<'h3'>) {
    return <h3 className={cn('text-lg font-semibold', className)} {...props} />;
}
