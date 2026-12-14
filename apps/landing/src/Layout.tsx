import type { ReactNode } from 'react';

import type { LandingConfig } from './config';

export const PRIVACY_PATH = '/privacidade/';
export const TERMS_PATH = '/termos/';

/** Cabeçalho, conteúdo e rodapé de toda página, com o atalho para pular direto ao conteúdo. */
export function Layout({
    config,
    nav,
    children,
}: {
    config: LandingConfig;
    nav?: ReactNode;
    children: ReactNode;
}) {
    return (
        <>
            <a className="skip-link" href="#conteudo">
                Pular para o conteúdo
            </a>
            <header className="site-header">
                <div className="container site-header__inner">
                    <a className="brand" href="/">
                        {/* O nome ao lado já diz o que é: o ícone é decorativo. */}
                        <img src="/favicon.svg" alt="" width={32} height={32} />
                        <span>FitHub</span>
                    </a>
                    {nav}
                </div>
            </header>
            <main id="conteudo" tabIndex={-1}>
                {children}
            </main>
            <footer className="site-footer">
                <div className="container site-footer__inner">
                    <nav aria-label="Rodapé">
                        <ul className="footer-links">
                            <li>
                                <a href={PRIVACY_PATH}>Política de privacidade</a>
                            </li>
                            <li>
                                <a href={TERMS_PATH}>Termos de uso</a>
                            </li>
                            <li>
                                {config.supportEmail === null ? (
                                    <span>Suporte: contato a definir</span>
                                ) : (
                                    <a href={`mailto:${config.supportEmail}`}>
                                        Suporte: {config.supportEmail}
                                    </a>
                                )}
                            </li>
                        </ul>
                    </nav>
                    <p className="muted">FitHub: treino e dieta do profissional ao cliente.</p>
                </div>
            </footer>
        </>
    );
}
