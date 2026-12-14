/**
 * Configuração do build da landing (DEV-0355), lida das variáveis de ambiente no `pnpm run build`. O site é estático:
 * os valores entram no HTML gerado e não mudam depois sem um build novo.
 *
 * - `LANDING_WEB_URL`: endereço da web do profissional, onde fica "Criar conta de profissional". Sem ela, a web local
 *   do `pnpm dev` (`http://localhost:5173/`), como o realm de desenvolvimento.
 * - `LANDING_SITE_URL`: endereço público da própria landing. Sem ela (o domínio ainda não existe), as metatags que
 *   exigem endereço absoluto (canonical, og:url e og:image) ficam de fora.
 * - `LANDING_SUPPORT_EMAIL`: e-mail de suporte do rodapé. Sem ele, o rodapé diz que o contato está a definir.
 */
export interface LandingConfig {
    webUrl: string;
    siteUrl: string | null;
    supportEmail: string | null;
}

export const DEFAULT_WEB_URL = 'http://localhost:5173/';

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

function present(value: string | undefined): string | null {
    const trimmed = value?.trim() ?? '';
    return trimmed === '' ? null : trimmed;
}

/** Endereço http(s) absoluto, sempre terminado em barra; qualquer outra coisa derruba o build. */
function httpUrl(name: string, value: string): string {
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        throw new Error(`${name} não é um endereço válido: ${value}`);
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new Error(`${name} precisa começar com http:// ou https://: ${value}`);
    }
    return url.href.endsWith('/') ? url.href : `${url.href}/`;
}

export function readLandingConfig(env: Record<string, string | undefined>): LandingConfig {
    const webUrl = present(env.LANDING_WEB_URL);
    const siteUrl = present(env.LANDING_SITE_URL);
    const supportEmail = present(env.LANDING_SUPPORT_EMAIL);
    if (supportEmail !== null && !EMAIL.test(supportEmail)) {
        throw new Error(`LANDING_SUPPORT_EMAIL não é um e-mail válido: ${supportEmail}`);
    }
    return {
        webUrl: webUrl === null ? DEFAULT_WEB_URL : httpUrl('LANDING_WEB_URL', webUrl),
        siteUrl: siteUrl === null ? null : httpUrl('LANDING_SITE_URL', siteUrl),
        supportEmail,
    };
}
