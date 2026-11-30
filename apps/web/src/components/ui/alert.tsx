import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/**
 * Aviso (DEV-0201): erro no perigo, anunciado na hora pelo leitor de tela; atenção no destaque suave (restrição do
 * cliente, vencimento); informação neutra. O texto diz o que aconteceu e o que fazer, sem código técnico.
 */
const alertVariants = cva('rounded-md border px-4 py-3 text-sm', {
    variants: {
        tone: {
            error: 'border-destructive/40 bg-card text-destructive',
            attention: 'border-transparent bg-accent text-accent-foreground',
            info: 'border-border bg-card text-muted-foreground',
        },
    },
    defaultVariants: { tone: 'error' },
});

type AlertProps = ComponentProps<'div'> & VariantProps<typeof alertVariants>;

export function Alert({ className, tone, role, ...props }: AlertProps) {
    // O erro interrompe o leitor de tela; atenção e informação são lidas como nota, sem interromper.
    const resolvedRole = role ?? (tone === 'error' || tone == null ? 'alert' : 'note');
    return <div role={resolvedRole} className={cn(alertVariants({ tone, className }))} {...props} />;
}
