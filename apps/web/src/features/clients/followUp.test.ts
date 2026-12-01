import { describe, expect, it } from 'vitest';

import { daysUntil, followUpStatus, isoDay, plusMonths, shortcutDate } from './followUp';

describe('datas do acompanhamento', () => {
    it('soma meses como a API, com o fim do mês no último dia', () => {
        expect(plusMonths('2026-11-23', 3)).toBe('2027-02-23');
        expect(plusMonths('2027-01-31', 1)).toBe('2027-02-28');
        expect(plusMonths('2026-11-30', 12)).toBe('2027-11-30');
    });

    it('conta os dias até a data no dia local', () => {
        expect(daysUntil('2026-12-01', '2026-11-23')).toBe(8);
        expect(daysUntil('2026-11-22', '2026-11-23')).toBe(-1);
        expect(isoDay(new Date(2026, 10, 23, 23, 59))).toBe('2026-11-23');
    });

    it('vencendo em até 7 dias, inclusive no próprio dia; vencido só pela API', () => {
        expect(followUpStatus('2026-12-01', false, '2026-11-23')).toEqual({ kind: 'ok' });
        expect(followUpStatus('2026-11-30', false, '2026-11-23')).toEqual({ kind: 'ending', days: 7 });
        expect(followUpStatus('2026-11-23', false, '2026-11-23')).toEqual({ kind: 'ending', days: 0 });
        expect(followUpStatus('2026-11-20', true, '2026-11-23')).toEqual({ kind: 'expired' });
    });

    it('o atalho conta da data atual se ela não passou, e de hoje se venceu, até 12 meses', () => {
        expect(shortcutDate('2026-12-10', 1, '2026-11-23')).toBe('2027-01-10');
        expect(shortcutDate('2026-11-01', 1, '2026-11-23')).toBe('2026-12-23');
        // A data atual já está a 11 meses: +2 passaria do máximo.
        expect(shortcutDate('2027-10-23', 1, '2026-11-23')).toBe('2027-11-23');
        expect(shortcutDate('2027-10-23', 2, '2026-11-23')).toBeUndefined();
    });
});
