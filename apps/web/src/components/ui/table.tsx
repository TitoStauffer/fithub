import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/**
 * Tabela da web (DEV-0201): o guia pede mais densidade que no app, com linhas e divisor em vez de cartões soltos. O
 * cabeçalho vai no apoio, e a linha ganha o destaque suave sob o ponteiro.
 */
export function Table({ className, ...props }: ComponentProps<'table'>) {
    return (
        <div className="w-full overflow-x-auto rounded-lg border border-border bg-card">
            <table className={cn('w-full border-collapse text-sm', className)} {...props} />
        </div>
    );
}

export function TableHead({ className, ...props }: ComponentProps<'th'>) {
    return (
        <th
            className={cn(
                'border-b border-border px-4 py-3 text-left font-semibold text-muted-foreground',
                className,
            )}
            {...props}
        />
    );
}

export function TableRow({ className, ...props }: ComponentProps<'tr'>) {
    return (
        <tr className={cn('border-b border-border last:border-0 hover:bg-accent/40', className)} {...props} />
    );
}

export function TableCell({ className, ...props }: ComponentProps<'td'>) {
    return <td className={cn('px-4 py-3 align-top', className)} {...props} />;
}
