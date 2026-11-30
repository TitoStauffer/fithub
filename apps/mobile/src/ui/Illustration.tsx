import type { ReactNode } from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { useColors } from './theme';

/** Os desenhos dos estados vazios (DEV-0200): um para cada coisa que ainda não chegou. */
export type IllustrationName = 'workout' | 'meals' | 'history' | 'assessment' | 'links';

const SIZE = 120;
// O traço usa a cor do Svg (currentColor), que vem do tema em uso.
const STROKE = {
    stroke: 'currentColor',
    strokeWidth: 3,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
} as const;

/**
 * Ilustração simples e quente de estado vazio, escolhida pelo Tito na DEV-0200: o traço no destaque sobre um círculo
 * no destaque suave, em SVG próprio, combinando com os ícones de traço do Lucide. É decorativa: quem a usa (o
 * `EmptyState`) a deixa fora do leitor de tela, e o texto ao lado diz o que falta.
 */
export function Illustration({ name }: { name: IllustrationName }) {
    const colors = useColors();
    return (
        <Svg
            width={SIZE}
            height={SIZE * 0.75}
            viewBox="0 0 120 90"
            color={colors.accent}
            testID={`illustration-${name}`}
        >
            <Circle cx={60} cy={48} r={36} fill={colors.accentSoft} />
            {DRAWINGS[name]}
            {/* O brilho no alto, o mesmo em todas, dá o tom de convite. */}
            <Path d="M88 14 l2.5 -5 l2.5 5 l5 2.5 l-5 2.5 l-2.5 5 l-2.5 -5 l-5 -2.5 z" fill={colors.accent} />
        </Svg>
    );
}

const DRAWINGS: Record<IllustrationName, ReactNode> = {
    // Haltere: sem ficha de treino.
    workout: (
        <>
            <Rect x={26} y={38} width={10} height={22} rx={3} fill="none" {...STROKE} />
            <Rect x={84} y={38} width={10} height={22} rx={3} fill="none" {...STROKE} />
            <Rect x={18} y={43} width={8} height={12} rx={2} fill="none" {...STROKE} />
            <Rect x={94} y={43} width={8} height={12} rx={2} fill="none" {...STROKE} />
            <Line x1={36} y1={49} x2={84} y2={49} {...STROKE} />
        </>
    ),
    // Prato com garfo e faca: sem plano alimentar.
    meals: (
        <>
            <Circle cx={60} cy={49} r={18} fill="none" {...STROKE} />
            <Circle cx={60} cy={49} r={10} fill="none" {...STROKE} />
            <Line x1={30} y1={32} x2={30} y2={66} {...STROKE} />
            <Path d="M26 32 v8 a4 4 0 0 0 8 0 v-8" fill="none" {...STROKE} />
            <Path d="M90 66 V32 c-5 3 -7 10 -7 18 h7" fill="none" {...STROKE} />
        </>
    ),
    // Calendário com o visto: sem histórico de treinos.
    history: (
        <>
            <Rect x={36} y={30} width={48} height={40} rx={6} fill="none" {...STROKE} />
            <Line x1={36} y1={42} x2={84} y2={42} {...STROKE} />
            <Line x1={48} y1={24} x2={48} y2={34} {...STROKE} />
            <Line x1={72} y1={24} x2={72} y2={34} {...STROKE} />
            <Path d="M50 56 l7 7 l13 -13" fill="none" {...STROKE} />
        </>
    ),
    // Fita métrica: sem avaliação.
    assessment: (
        <>
            <Circle cx={50} cy={48} r={16} fill="none" {...STROKE} />
            <Circle cx={50} cy={48} r={4} fill="none" {...STROKE} />
            <Path d="M50 64 H92 v-10 H66" fill="none" {...STROKE} />
            <Line x1={74} y1={64} x2={74} y2={59} {...STROKE} />
            <Line x1={82} y1={64} x2={82} y2={59} {...STROKE} />
        </>
    ),
    // Duas pessoas: sem vínculo com profissional.
    links: (
        <>
            <Circle cx={48} cy={40} r={8} fill="none" {...STROKE} />
            <Path d="M32 68 c0 -10 7 -16 16 -16 s16 6 16 16" fill="none" {...STROKE} />
            <Circle cx={76} cy={42} r={7} fill="none" {...STROKE} />
            <Path d="M68 54 c2 -1 5 -2 8 -2 c8 0 13 6 13 14" fill="none" {...STROKE} />
        </>
    ),
};
