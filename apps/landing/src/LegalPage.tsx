import type { LandingConfig } from './config';
import { Layout, PRIVACY_PATH, TERMS_PATH } from './Layout';
import { Markdown, type LinkMap } from './markdown';

/** Os documentos legais que têm página na landing; link para qualquer outro fica como texto. */
export const LEGAL_LINKS: LinkMap = {
    'politica-de-privacidade.md': PRIVACY_PATH,
    'termos-de-uso.md': TERMS_PATH,
};

/** Página de um texto legal oficial: o título do arquivo é o h1 da página. */
export function LegalPage({ config, source }: { config: LandingConfig; source: string }) {
    return (
        <Layout config={config}>
            <article className="section">
                <div className="container legal">
                    <Markdown source={source} links={LEGAL_LINKS} />
                    <p>
                        <a href="/">Voltar para o início</a>
                    </p>
                </div>
            </article>
        </Layout>
    );
}
