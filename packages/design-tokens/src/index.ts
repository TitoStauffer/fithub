/**
 * Tokens de design do FitHub (DEV-0194): a única fonte dos valores visuais da web e do app, tirados do guia de
 * identidade visual (docs/00-oficial/identidade-visual.md, ADR-017). Sem dependência e sem lógica de tela.
 *
 * As cores são por papel, nunca pelo nome da cor: o modo escuro (DEV-0203) troca só os valores.
 */

/** Papéis de cor. O comentário diz onde cada um entra; o guia tem a tabela completa. */
export interface ColorRoles {
    /** Fundo das telas (areia). */
    background: string;
    /** Cartões, folhas e barra de abas. */
    surface: string;
    /** Texto principal. */
    text: string;
    /** Texto secundário, legendas e datas. */
    textSecondary: string;
    /** Botão principal, marca de concluído, aba ativa e anel de foco. */
    accent: string;
    /** Texto e ícone em cima do destaque. */
    onAccent: string;
    /** O destaque sob o ponteiro (DEV-0339): o botão principal escurece no hover da web. */
    accentHover: string;
    /** Link e texto em laranja sobre o fundo ou o cartão. */
    accentText: string;
    /** Fundo de etiqueta e de item selecionado. */
    accentSoft: string;
    /** Texto em cima do destaque suave. */
    onAccentSoft: string;
    /** Contorno de campo, caixa de seleção vazia e ícone inativo. */
    controlBorder: string;
    /** Linha entre itens de lista (decorativa, sem exigência de contraste). */
    divider: string;
    /** Erro e ação destrutiva. */
    danger: string;
    /** Texto em cima do perigo. */
    onDanger: string;
    /** O perigo sob o ponteiro (DEV-0339): o botão destrutivo escurece no hover da web. */
    dangerHover: string;
    /** Confirmação e meta batida. */
    success: string;
}

export const colors: ColorRoles = {
    background: '#F4EEE6',
    surface: '#FFFCF8',
    text: '#2B2420',
    textSecondary: '#6E625A',
    accent: '#B85A1E',
    onAccent: '#FFFFFF',
    accentHover: '#9A4A17',
    accentText: '#A04E17',
    accentSoft: '#F9E4D2',
    onAccentSoft: '#7C3A10',
    controlBorder: '#8F7F72',
    divider: '#E8DED2',
    danger: '#B3261E',
    onDanger: '#FFFFFF',
    dangerHover: '#962019',
    success: '#2A7148',
};

/**
 * Paleta escura (DEV-0203), com os mesmos papéis da clara: o fundo espresso quente e o pêssego mais claro, escolhidos
 * pelo Tito em telas completas lado a lado. Todo par de `contrastPairs` também passa nela.
 */
export const darkColors: ColorRoles = {
    background: '#1C1714',
    surface: '#2A231F',
    text: '#F4EEE6',
    textSecondary: '#B8AA9E',
    accent: '#E08A4F',
    onAccent: '#1C1714',
    accentHover: '#C7733D',
    accentText: '#F0A97A',
    accentSoft: '#4A2E1C',
    onAccentSoft: '#F9E4D2',
    controlBorder: '#8C7B6E',
    divider: '#3A312B',
    danger: '#F2857B',
    onDanger: '#1C1714',
    dangerHover: '#D96F66',
    success: '#6CC08F',
};

/** A escolha do tema que a pessoa faz no app e na web; o padrão é seguir o aparelho. */
export type ThemePreference = 'light' | 'dark' | 'system';

/** A paleta do esquema em uso: a clara ou a escura. */
export function paletteFor(scheme: 'light' | 'dark'): ColorRoles {
    return scheme === 'dark' ? darkColors : colors;
}

/** Espaçamento em múltiplos de 4. A chave é o passo (como no Tailwind), o valor é em pontos (app) ou pixels (web). */
export const space = {
    1: 4,
    2: 8,
    3: 12,
    4: 16,
    5: 20,
    6: 24,
    8: 32,
    10: 40,
} as const;

/** Margem lateral das telas. */
export const screenMargin = { mobile: 16, web: 24 } as const;

/** Cantos: etiqueta pequena e campo, botão, cartão e pílula. */
export const radius = { sm: 8, md: 14, lg: 18, full: 999 } as const;

/** Área mínima de toque no app, inclusive para ícone sozinho. */
export const minTouchTarget = 44;

export const fontFamily = 'Plus Jakarta Sans';

export interface TextStyle {
    fontSize: number;
    lineHeight: number;
    fontWeight: 400 | 500 | 600 | 700;
}

/** Escala de texto do guia. Nada abaixo de 12. */
export const textStyles = {
    display: { fontSize: 28, lineHeight: 34, fontWeight: 700 },
    title: { fontSize: 22, lineHeight: 28, fontWeight: 700 },
    subtitle: { fontSize: 18, lineHeight: 24, fontWeight: 600 },
    body: { fontSize: 16, lineHeight: 24, fontWeight: 400 },
    bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: 600 },
    secondary: { fontSize: 14, lineHeight: 20, fontWeight: 400 },
    caption: { fontSize: 12, lineHeight: 16, fontWeight: 500 },
} as const satisfies Record<string, TextStyle>;

/**
 * Pares de cor que a interface usa, com o contraste mínimo da WCAG 2.2 AA: 4,5:1 para texto (1.4.3) e 3:1 para borda
 * de controle, ícone e anel de foco (1.4.11). Par novo na interface entra aqui, e o teste do pacote o confere.
 */
export const contrastPairs: readonly {
    foreground: keyof ColorRoles;
    background: keyof ColorRoles;
    kind: 'text' | 'nonText';
}[] = [
    { foreground: 'text', background: 'background', kind: 'text' },
    { foreground: 'text', background: 'surface', kind: 'text' },
    { foreground: 'textSecondary', background: 'background', kind: 'text' },
    { foreground: 'textSecondary', background: 'surface', kind: 'text' },
    { foreground: 'onAccent', background: 'accent', kind: 'text' },
    { foreground: 'accentText', background: 'background', kind: 'text' },
    { foreground: 'accentText', background: 'surface', kind: 'text' },
    { foreground: 'onAccentSoft', background: 'accentSoft', kind: 'text' },
    { foreground: 'danger', background: 'background', kind: 'text' },
    { foreground: 'danger', background: 'surface', kind: 'text' },
    { foreground: 'onDanger', background: 'danger', kind: 'text' },
    { foreground: 'success', background: 'background', kind: 'text' },
    { foreground: 'success', background: 'surface', kind: 'text' },
    { foreground: 'controlBorder', background: 'background', kind: 'nonText' },
    { foreground: 'controlBorder', background: 'surface', kind: 'nonText' },
    { foreground: 'accent', background: 'background', kind: 'nonText' },
    { foreground: 'accent', background: 'surface', kind: 'nonText' },
    // A barra do descanso da sessão (DEV-0198): fundo no texto, rótulo no cartão e ações no destaque suave.
    { foreground: 'surface', background: 'text', kind: 'text' },
    { foreground: 'accentSoft', background: 'text', kind: 'text' },
    // O ✓ da série feita na sessão (DEV-0198): o ícone em "sobre o destaque" no sucesso.
    { foreground: 'onAccent', background: 'success', kind: 'nonText' },
    // A barra de macro da dieta (DEV-0199): o preenchimento no destaque sobre o trilho no divisor.
    { foreground: 'accent', background: 'divider', kind: 'nonText' },
    // O hover dos botões da web (DEV-0339): o rótulo continua legível no destaque e no perigo escurecidos.
    { foreground: 'onAccent', background: 'accentHover', kind: 'text' },
    { foreground: 'onDanger', background: 'dangerHover', kind: 'text' },
];

/** Contraste mínimo de cada tipo de par, pela WCAG 2.2 AA. */
export const minContrast = { text: 4.5, nonText: 3 } as const;

/** Luminância relativa de uma cor `#RRGGBB`, pela definição da WCAG 2.2. */
export function relativeLuminance(hex: string): number {
    if (!/^#[0-9A-F]{6}$/i.test(hex)) throw new Error(`Cor fora do formato #RRGGBB: ${hex}`);
    // Canal linear a partir do par hexadecimal que começa na posição dada.
    const channel = (start: number) => {
        const value = parseInt(hex.slice(start, start + 2), 16) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Razão de contraste entre duas cores, de 1 a 21. */
export function contrastRatio(first: string, second: string): number {
    const [a, b] = [relativeLuminance(first), relativeLuminance(second)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
