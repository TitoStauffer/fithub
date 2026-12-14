import { colors, darkColors, type ColorRoles } from '@fithub/design-tokens';
import fontUrl from '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?url';
import type { ReactNode } from 'react';

import type { LandingConfig } from './config';
import styles from './styles.css?inline';

/** As cores do pacote de tokens como variáveis CSS (`--color-text-secondary`): o styles.css não tem cor solta. */
function colorVariables(palette: ColorRoles): string {
    return Object.entries(palette)
        .map(
            ([role, value]) =>
                `--color-${role.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}:${value};`,
        )
        .join('');
}

export const tokenStyles =
    `@font-face{font-family:'Plus Jakarta Sans Variable';font-style:normal;font-display:swap;font-weight:200 800;` +
    `src:url(${fontUrl}) format('woff2-variations');}` +
    `:root{${colorVariables(colors)}}` +
    `@media (prefers-color-scheme: dark){:root{${colorVariables(darkColors)}}}`;

interface DocumentProps {
    title: string;
    description: string;
    /** Caminho da página a partir da raiz do site, com a barra final ("/", "/privacidade/"). */
    path: string;
    config: LandingConfig;
    children: ReactNode;
}

/** O HTML inteiro de uma página: metadados para buscadores e compartilhamento, ícones e o CSS embutido. */
export function Document({ title, description, path, config, children }: DocumentProps) {
    const pageUrl = config.siteUrl === null ? null : new URL(path, config.siteUrl).href;
    const imageUrl = config.siteUrl === null ? null : new URL('/apple-touch-icon.png', config.siteUrl).href;
    return (
        <html lang="pt-BR">
            <head>
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <title>{title}</title>
                <meta name="description" content={description} />
                <meta name="theme-color" content={colors.background} />
                <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
                <link rel="icon" href="/favicon.ico" sizes="any" />
                <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
                {pageUrl === null ? null : <link rel="canonical" href={pageUrl} />}
                <meta property="og:type" content="website" />
                <meta property="og:locale" content="pt_BR" />
                <meta property="og:site_name" content="FitHub" />
                <meta property="og:title" content={title} />
                <meta property="og:description" content={description} />
                {pageUrl === null ? null : <meta property="og:url" content={pageUrl} />}
                {imageUrl === null ? null : <meta property="og:image" content={imageUrl} />}
                <meta name="twitter:card" content="summary" />
                {/* CSS do próprio build (tokens e styles.css), sem entrada de fora: vai sem escapar as aspas. */}
                <style dangerouslySetInnerHTML={{ __html: tokenStyles + styles }} />
            </head>
            <body>{children}</body>
        </html>
    );
}
