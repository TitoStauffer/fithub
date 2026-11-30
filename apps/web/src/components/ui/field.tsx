import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/** Classes comuns dos campos (DEV-0201): fundo do cartão, borda de controle, canto de 8 e o anel de foco no destaque. */
const fieldClass =
    'w-full rounded-sm border border-input bg-card px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive';

export function Input({ className, ...props }: ComponentProps<'input'>) {
    return <input className={cn(fieldClass, 'h-10', className)} {...props} />;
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
