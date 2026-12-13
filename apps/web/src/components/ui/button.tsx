import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/**
 * Botão do shadcn/ui (estilo new-york), no visual do guia (DEV-0201): principal no destaque, contorno no cartão com o
 * rótulo no destaque como texto, discreto e destrutivo no perigo. Componentes de ui/ são copiados do shadcn e
 * ajustados aqui.
 *
 * Hover e foco (DEV-0339): o principal e o destrutivo escurecem sob o ponteiro (os papéis "sob o ponteiro" do pacote
 * de tokens), o contorno e o discreto ganham o destaque suave e o link engrossa o sublinhado. O foco pelo teclado é o
 * anel no destaque. Desabilitado não reage ao ponteiro. O cursor de mão vem da camada base do index.css.
 */
const buttonVariants = cva(
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50',
    {
        variants: {
            variant: {
                default: 'bg-primary text-primary-foreground hover:bg-primary-hover',
                outline:
                    'border border-border bg-card text-accent-text hover:bg-accent hover:text-accent-foreground',
                ghost: 'text-accent-text hover:bg-accent hover:text-accent-foreground',
                destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive-hover',
                // Texto que age como link mas é botão (abre outra tela de fora, como o cadastro no Keycloak).
                link: 'text-accent-text underline underline-offset-4 hover:decoration-2',
            },
            size: {
                default: 'h-10 px-5 py-2',
                sm: 'h-8 rounded-sm px-3 text-xs',
                // Dentro de uma frase, com a altura e o espaço do texto em volta.
                inline: 'h-auto p-0 align-baseline',
            },
        },
        defaultVariants: { variant: 'default', size: 'default' },
    },
);

type ButtonProps = ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
    const Component = asChild ? Slot : 'button';
    return <Component className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { buttonVariants };
