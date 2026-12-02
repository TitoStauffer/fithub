import { describe, expect, it } from 'vitest';

import { measureText } from './number';

describe('número de medida na web (DEV-0221)', () => {
    it('usa a vírgula decimal, sem separador de milhar', () => {
        expect(measureText(64.5)).toBe('64,5');
        expect(measureText(26.1)).toBe('26,1');
        expect(measureText(1250.5)).toBe('1250,5');
        expect(measureText(64)).toBe('64');
        expect(measureText(0)).toBe('0');
    });

    it('sem valor, texto vazio', () => {
        expect(measureText(undefined)).toBe('');
        expect(measureText(null)).toBe('');
    });
});
