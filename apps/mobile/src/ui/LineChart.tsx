import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { space, useColors } from './theme';

const HEIGHT = space[10] + space[8];
// Respiro em cima e embaixo para o traço e o ponto final não encostarem na borda.
const PAD = space[2];

/** Os pontos do gráfico, de 0 a `width` e de `PAD` a `HEIGHT - PAD`, com o mais alto em cima. */
export function chartPoints(values: number[], width: number): { x: number; y: number }[] {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    const step = values.length > 1 ? width / (values.length - 1) : 0;
    return values.map((value, index) => ({
        x: values.length > 1 ? index * step : width / 2,
        // Série reta (todos iguais) fica no meio.
        y: max === min ? HEIGHT / 2 : PAD + (1 - (value - min) / range) * (HEIGHT - 2 * PAD),
    }));
}

/**
 * Gráfico de linha da evolução (DEV-0200, escolha do Tito): a linha no destaque, a área suave no destaque suave e o
 * último ponto marcado. É desenho: o valor atual e a variação vão escritos por quem o usa, e o leitor de tela lê o
 * `accessibilityLabel`.
 */
export function LineChart({ values, accessibilityLabel }: { values: number[]; accessibilityLabel: string }) {
    const colors = useColors();
    const [width, setWidth] = useState(0);
    const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
    const points = width > 0 && values.length > 0 ? chartPoints(values, width) : [];
    const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x} ${point.y}`).join(' ');
    const last = points[points.length - 1];
    const first = points[0];

    return (
        <View
            onLayout={onLayout}
            style={{ height: HEIGHT }}
            accessible
            accessibilityRole="image"
            accessibilityLabel={accessibilityLabel}
            testID="line-chart"
        >
            {last && first ? (
                <Svg width={width} height={HEIGHT}>
                    <Path
                        d={`${line} L${last.x} ${HEIGHT} L${first.x} ${HEIGHT} Z`}
                        fill={colors.accentSoft}
                    />
                    <Path
                        d={line}
                        fill="none"
                        stroke={colors.accent}
                        strokeWidth={2.5}
                        strokeLinejoin="round"
                    />
                    <Circle cx={last.x} cy={last.y} r={4} fill={colors.accent} />
                </Svg>
            ) : null}
        </View>
    );
}
