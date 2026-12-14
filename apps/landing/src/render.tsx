import { renderToStaticMarkup } from 'react-dom/server';

import privacyPolicy from '../../../docs/00-oficial/legal/politica-de-privacidade.md?raw';
import termsOfUse from '../../../docs/00-oficial/legal/termos-de-uso.md?raw';
import type { LandingConfig } from './config';
import { Document } from './Document';
import { HomePage } from './HomePage';
import { PRIVACY_PATH, TERMS_PATH } from './Layout';
import { LegalPage } from './LegalPage';

export { readLandingConfig } from './config';

export interface RenderedPage {
    /** Arquivo dentro do dist ("index.html", "privacidade/index.html"). */
    file: string;
    html: string;
}

const DESCRIPTION =
    'Personal trainers e nutricionistas prescrevem treino e dieta e acompanham a evolução de alunos e pacientes. Quem treina recebe tudo no app e é dono dos próprios dados.';

function page(file: string, document: React.ReactElement): RenderedPage {
    return { file, html: `<!doctype html>${renderToStaticMarkup(document)}` };
}

/**
 * Todas as páginas do site (DEV-0355). A política e os termos saem dos arquivos oficiais de docs/00-oficial/legal,
 * importados como texto no build: mudar o texto lá muda a página no build seguinte.
 */
export function renderSite(config: LandingConfig): RenderedPage[] {
    return [
        page(
            'index.html',
            <Document
                title="FitHub: treino e dieta do profissional para você"
                description={DESCRIPTION}
                path="/"
                config={config}
            >
                <HomePage config={config} />
            </Document>,
        ),
        page(
            'privacidade/index.html',
            <Document
                title="Política de privacidade | FitHub"
                description="Como o FitHub trata os dados pessoais e os dados de saúde, de acordo com a LGPD."
                path={PRIVACY_PATH}
                config={config}
            >
                <LegalPage config={config} source={privacyPolicy} />
            </Document>,
        ),
        page(
            'termos/index.html',
            <Document
                title="Termos de uso | FitHub"
                description="As regras de uso do FitHub para profissionais e para quem treina."
                path={TERMS_PATH}
                config={config}
            >
                <LegalPage config={config} source={termsOfUse} />
            </Document>,
        ),
    ];
}
