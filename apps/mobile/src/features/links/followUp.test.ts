import { daysUntil, followUpNotice, isoDay, plusDays } from './followUp';

describe('datas do acompanhamento no app', () => {
    it('conta os dias no dia local', () => {
        expect(daysUntil('2026-12-01', '2026-11-23')).toBe(8);
        expect(isoDay(new Date(2026, 10, 23, 23, 59))).toBe('2026-11-23');
        expect(plusDays('2026-11-20', 30)).toBe('2026-12-20');
    });

    it('avisa de 7 dias antes até a data; o vencido vem da API, com o último dia de renovação', () => {
        expect(followUpNotice('2026-12-01', false, '2026-11-23')).toEqual({ kind: 'ok' });
        expect(followUpNotice('2026-11-30', false, '2026-11-23')).toEqual({ kind: 'ending', days: 7 });
        expect(followUpNotice('2026-11-20', true, '2026-11-23')).toEqual({
            kind: 'expired',
            lastRenewalDay: '2026-12-20',
        });
    });
});
