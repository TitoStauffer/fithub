import { previewFeaturesEnabled, showPreviewFeatures } from './previewFeatures';

describe('áreas em construção (DEV-0339)', () => {
    it('sem a configuração, aparecem no desenvolvimento e somem no build de produção', () => {
        expect(previewFeaturesEnabled(true, undefined)).toBe(true);
        expect(previewFeaturesEnabled(false, undefined)).toBe(false);
        expect(previewFeaturesEnabled(false, '')).toBe(false);
    });

    it('"true" liga no build do beta, e "false" desliga no desenvolvimento', () => {
        expect(previewFeaturesEnabled(false, 'true')).toBe(true);
        expect(previewFeaturesEnabled(true, 'false')).toBe(false);
    });

    it('valor que não é "true" nem "false" segue o modo, e não liga a área no build de produção', () => {
        expect(previewFeaturesEnabled(false, '1')).toBe(false);
        expect(previewFeaturesEnabled(false, 'TRUE')).toBe(false);
        expect(previewFeaturesEnabled(true, 'sim')).toBe(true);
    });

    describe('a configuração do app', () => {
        const original = process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES;
        afterEach(() => {
            if (original === undefined) delete process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES;
            else process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = original;
        });

        it('lê EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES a cada chamada', () => {
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'false';
            expect(showPreviewFeatures()).toBe(false);
            process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES = 'true';
            expect(showPreviewFeatures()).toBe(true);
        });

        it('sem a variável, segue o modo de desenvolvimento do app', () => {
            delete process.env.EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES;
            // No Jest, o app roda em desenvolvimento (`__DEV__`), como no `pnpm --filter mobile start`.
            expect(__DEV__).toBe(true);
            expect(showPreviewFeatures()).toBe(true);
        });
    });
});
