import { describe, expect, it } from 'vitest';

import { DEFAULT_WEB_URL, readLandingConfig } from './config';

describe('readLandingConfig', () => {
    it('sem variáveis, usa a web local e deixa o site e o suporte vazios', () => {
        expect(readLandingConfig({})).toEqual({ webUrl: DEFAULT_WEB_URL, siteUrl: null, supportEmail: null });
    });

    it('variável só com espaços conta como vazia', () => {
        expect(
            readLandingConfig({ LANDING_WEB_URL: '  ', LANDING_SITE_URL: ' ', LANDING_SUPPORT_EMAIL: ' ' }),
        ).toEqual({ webUrl: DEFAULT_WEB_URL, siteUrl: null, supportEmail: null });
    });

    it('usa os endereços informados, com a barra final', () => {
        const config = readLandingConfig({
            LANDING_WEB_URL: 'https://app.exemplo.com.br',
            LANDING_SITE_URL: 'https://exemplo.com.br/',
            LANDING_SUPPORT_EMAIL: ' suporte@exemplo.com.br ',
        });
        expect(config).toEqual({
            webUrl: 'https://app.exemplo.com.br/',
            siteUrl: 'https://exemplo.com.br/',
            supportEmail: 'suporte@exemplo.com.br',
        });
    });

    it('aceita endereço http:// informado', () => {
        expect(readLandingConfig({ LANDING_WEB_URL: 'http://192.168.0.10:5173' }).webUrl).toBe(
            'http://192.168.0.10:5173/',
        );
    });

    it('mantém o caminho do endereço da web', () => {
        expect(readLandingConfig({ LANDING_WEB_URL: 'https://exemplo.com.br/web' }).webUrl).toBe(
            'https://exemplo.com.br/web/',
        );
    });

    it('recusa endereço da web que não é http(s)', () => {
        expect(() => readLandingConfig({ LANDING_WEB_URL: 'javascript:alert(1)' })).toThrow(
            'LANDING_WEB_URL precisa começar com http:// ou https://',
        );
    });

    it('recusa endereço da web inválido', () => {
        expect(() => readLandingConfig({ LANDING_WEB_URL: 'app.exemplo.com.br' })).toThrow(
            'LANDING_WEB_URL não é um endereço válido',
        );
    });

    it('recusa endereço do site que não é http(s)', () => {
        expect(() => readLandingConfig({ LANDING_SITE_URL: 'ftp://exemplo.com.br' })).toThrow(
            'LANDING_SITE_URL precisa começar com http:// ou https://',
        );
    });

    it('recusa e-mail de suporte inválido', () => {
        expect(() => readLandingConfig({ LANDING_SUPPORT_EMAIL: 'suporte' })).toThrow(
            'LANDING_SUPPORT_EMAIL não é um e-mail válido',
        );
    });
});
