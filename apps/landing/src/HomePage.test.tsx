import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { LandingConfig } from './config';
import { HomePage } from './HomePage';
import { clientPlus, formatPrice, professionalPlans } from './plans';

const config: LandingConfig = {
    webUrl: 'https://app.exemplo.com.br/',
    siteUrl: null,
    supportEmail: null,
};

function renderHome(overrides: Partial<LandingConfig> = {}) {
    return render(<HomePage config={{ ...config, ...overrides }} />);
}

describe('HomePage', () => {
    it('tem um h1 só, com a proposta do FitHub', () => {
        renderHome();
        const titles = screen.getAllByRole('heading', { level: 1 });
        expect(titles).toHaveLength(1);
        expect(titles[0]).toHaveTextContent('Treino e dieta num lugar só');
    });

    it('tem os marcos de cabeçalho, conteúdo e rodapé e o atalho para o conteúdo', () => {
        renderHome();
        expect(screen.getByRole('banner')).toBeInTheDocument();
        expect(screen.getByRole('main')).toHaveAttribute('id', 'conteudo');
        expect(screen.getByRole('contentinfo')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Pular para o conteúdo' })).toHaveAttribute(
            'href',
            '#conteudo',
        );
    });

    it('abre com os dois lados por igual, cada um com o seu botão', () => {
        renderHome();
        const hero = screen.getByRole('region', { name: /Treino e dieta num lugar só/ });
        const professional = within(hero).getByRole('heading', { name: 'Para profissionais' }).closest('li')!;
        const client = within(hero).getByRole('heading', { name: 'Para você que treina' }).closest('li')!;
        expect(
            within(professional).getByRole('link', { name: 'Criar conta de profissional' }),
        ).toBeInTheDocument();
        expect(within(client).getByRole('link', { name: 'Conhecer o app' })).toBeInTheDocument();
    });

    it('leva todo botão do profissional ao cadastro na web configurada', () => {
        renderHome();
        const buttons = screen.getAllByRole('link', { name: 'Criar conta de profissional' });
        expect(buttons.length).toBeGreaterThanOrEqual(2);
        for (const button of buttons) {
            expect(button).toHaveAttribute('href', 'https://app.exemplo.com.br/');
        }
    });

    it('leva o botão do cliente ao aviso de que o app chega às lojas em breve, sem formulário', () => {
        const { container } = renderHome();
        for (const button of screen.getAllByRole('link', { name: 'Conhecer o app' })) {
            expect(button).toHaveAttribute('href', '#app-em-breve');
        }
        const notice = container.querySelector('#app-em-breve');
        expect(notice).toHaveTextContent('O app chega às lojas em breve');
        expect(notice).toHaveTextContent('ainda não está na App Store nem no Google Play');
        expect(container.querySelector('form, input, textarea, select')).toBeNull();
    });

    it('mostra os planos do profissional com os preços da tabela única', () => {
        renderHome();
        const section = screen.getByRole('region', { name: 'Para personal trainers e nutricionistas' });
        for (const plan of professionalPlans) {
            const card = within(section).getByRole('heading', { name: plan.name }).closest('li')!;
            expect(card.textContent).toContain(`${formatPrice(plan.priceCents)}${plan.period}`);
            expect(card).toHaveTextContent(plan.summary);
        }
        expect(within(section).getByRole('heading', { name: 'Ficha de treino' })).toBeInTheDocument();
        expect(within(section).getByRole('heading', { name: 'Plano alimentar' })).toBeInTheDocument();
        expect(
            within(section).getByRole('heading', { name: 'Acompanhamento de quem você atende' }),
        ).toBeInTheDocument();
    });

    it('mostra os planos do cliente com os preços da tabela única', () => {
        renderHome();
        const section = screen.getByRole('region', { name: 'Para quem treina e cuida da alimentação' });
        const plus = within(section).getByRole('heading', { name: 'Plus' }).closest('li')!;
        expect(plus.textContent).toContain(`${formatPrice(clientPlus.monthlyCents)}/mês`);
        expect(plus.textContent).toContain(`Ou ${formatPrice(clientPlus.yearlyCents)} por ano`);
        expect(within(section).getByRole('heading', { name: 'Grátis' }).closest('li')?.textContent).toContain(
            formatPrice(0),
        );
        expect(within(section).getByRole('heading', { name: 'Acompanhado' }).closest('li')).toHaveTextContent(
            'pago pelo profissional',
        );
        expect(
            within(section).getByRole('heading', { name: 'Treino e dieta do seu profissional' }),
        ).toBeInTheDocument();
        expect(
            within(section).getByRole('heading', { name: 'O básico grátis, sem profissional' }),
        ).toBeInTheDocument();
    });

    it('tem como funciona, privacidade e perguntas frequentes', () => {
        renderHome();
        const steps = screen.getByRole('region', { name: 'Como funciona' });
        expect(within(steps).getAllByRole('listitem')).toHaveLength(4);
        expect(steps).toHaveTextContent('por e-mail, link ou código');
        const privacy = screen.getByRole('region', { name: 'Seus dados de saúde são seus' });
        expect(within(privacy).getByRole('link', { name: 'Ler a política de privacidade' })).toHaveAttribute(
            'href',
            '/privacidade/',
        );
        const faq = screen.getByRole('region', { name: 'Perguntas frequentes' });
        expect(faq.querySelectorAll('details summary').length).toBeGreaterThanOrEqual(5);
    });

    // Code Review do PR #688: a guarda do histórico tem a exceção das fotos do grátis (BR-06, BR-16).
    it('conta a exceção das fotos do grátis onde promete o histórico', () => {
        renderHome();
        const free = screen
            .getByRole('heading', { name: 'O básico grátis, sem profissional' })
            .closest('li')!;
        expect(free).toHaveTextContent('A exceção são as fotos: se você passar 6 meses sem entrar no app');
        const faq = screen.getByText('O que acontece quando o acompanhamento termina?').closest('details')!;
        expect(faq).toHaveTextContent('passar 6 meses sem entrar no app, as suas fotos são apagadas');
        expect(document.body).not.toHaveTextContent(
            /todo o histórico|Tudo o que você registrou|sempre com você/,
        );
    });

    it('leva o rodapé à política, aos termos e ao contato a definir sem e-mail', () => {
        renderHome();
        const footer = screen.getByRole('contentinfo');
        expect(within(footer).getByRole('link', { name: 'Política de privacidade' })).toHaveAttribute(
            'href',
            '/privacidade/',
        );
        expect(within(footer).getByRole('link', { name: 'Termos de uso' })).toHaveAttribute(
            'href',
            '/termos/',
        );
        expect(footer).toHaveTextContent('Suporte: contato a definir');
        expect(within(footer).queryByRole('link', { name: /Suporte/ })).toBeNull();
    });

    it('com o e-mail de suporte, o rodapé leva a ele', () => {
        renderHome({ supportEmail: 'suporte@exemplo.com.br' });
        expect(screen.getByRole('link', { name: 'Suporte: suporte@exemplo.com.br' })).toHaveAttribute(
            'href',
            'mailto:suporte@exemplo.com.br',
        );
    });

    it('toda imagem tem texto alternativo', () => {
        const { container } = renderHome();
        const images = container.querySelectorAll('img');
        expect(images.length).toBeGreaterThan(0);
        for (const image of images) {
            expect(image).toHaveAttribute('alt');
        }
    });
});
