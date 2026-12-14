import type { ReactNode } from 'react';

import type { LandingConfig } from './config';
import { Layout, PRIVACY_PATH } from './Layout';
import { clientPlus, formatPrice, professionalPlans } from './plans';

/** Para onde o botão do cliente leva: o aviso de que o app ainda não está nas lojas, sem formulário. */
export const APP_SOON_ID = 'app-em-breve';

function Feature({ title, children }: { title: string; children: ReactNode }) {
    return (
        <li className="card">
            <h3>{title}</h3>
            <p>{children}</p>
        </li>
    );
}

function PriceCard({
    name,
    price,
    period,
    children,
}: {
    name: string;
    price: string;
    period?: string;
    children: ReactNode;
}) {
    return (
        <li className="card price-card">
            <h4>{name}</h4>
            <p className="price">
                {price}
                {period ? <span className="price__period">{period}</span> : null}
            </p>
            <p className="muted">{children}</p>
        </li>
    );
}

function ProfessionalCta({ config }: { config: LandingConfig }) {
    return (
        <a className="button" href={config.webUrl}>
            Criar conta de profissional
        </a>
    );
}

function ClientCta() {
    return (
        <a className="button" href={`#${APP_SOON_ID}`}>
            Conhecer o app
        </a>
    );
}

const FAQ: { question: string; answer: ReactNode }[] = [
    {
        question: 'Preciso de um profissional para usar o app?',
        answer: 'Não. Sem profissional, você usa o plano grátis: monta a sua ficha, registra treinos e peso e acompanha os seus recordes. Quando quiser mais, assina o Plus.',
    },
    {
        question: 'Quanto eu pago quando tenho profissional?',
        answer: 'Nada. Com vínculo ativo, você tem tudo do Plus enquanto o acompanhamento durar, porque o plano do profissional cobre o app de quem ele acompanha.',
    },
    {
        question: 'Posso ter personal e nutricionista ao mesmo tempo?',
        answer: 'Pode: um personal e uma nutricionista ativos ao mesmo tempo. O personal não vê a sua dieta, a nutricionista não vê os seus treinos, e trocar de profissional leva um passo, com confirmação.',
    },
    {
        question: 'O que acontece quando o acompanhamento termina?',
        answer: 'O profissional perde o acesso aos seus dados, e você continua com o histórico, inclusive as fichas e os planos que recebeu. Você ainda ganha 30 dias de Plus. Se depois ficar no grátis e passar 6 meses sem entrar no app, as suas fotos são apagadas, com aviso por e-mail 30 dias antes.',
    },
    {
        question: 'Como funciona o plano Início para profissionais?',
        answer: 'É grátis, sem prazo, até 3 alunos ou pacientes ativos. Antes de liberar, a nossa equipe confere o seu registro no CREF ou no CRN na consulta pública do conselho, e os seus alunos e pacientes passam a ver o selo "registro conferido".',
    },
    {
        question: 'Como pago a assinatura?',
        answer: 'Pela web, com cartão de crédito, em cobrança recorrente pelo Asaas. Vale para os planos do profissional e para o Plus de quem treina sem profissional. O app mostra o que o Plus inclui, mas a assinatura é feita na web.',
    },
    {
        question: 'Quando o app chega às lojas?',
        answer: 'Em breve, para iPhone e Android. O lado do profissional fica na web, no computador.',
    },
];

/** A página inicial: abertura, profissionais, clientes, como funciona, privacidade e perguntas frequentes. */
export function HomePage({ config }: { config: LandingConfig }) {
    const nav = (
        <nav aria-label="Seções">
            <ul className="nav-links">
                <li>
                    <a href="#profissionais">Profissionais</a>
                </li>
                <li>
                    <a href="#clientes">Para você</a>
                </li>
                <li>
                    <a href="#como-funciona">Como funciona</a>
                </li>
                <li>
                    <a href="#perguntas">Perguntas</a>
                </li>
            </ul>
        </nav>
    );

    return (
        <Layout config={config} nav={nav}>
            <section className="hero" aria-labelledby="titulo">
                <div className="container">
                    <h1 id="titulo">Treino e dieta num lugar só, do profissional para você.</h1>
                    <p className="lead">
                        Personal trainers e nutricionistas prescrevem e acompanham pela web. Quem treina
                        recebe tudo no app, registra o que fez e continua dono dos próprios dados.
                    </p>
                    <ul className="audiences">
                        <li className="card audience">
                            <h2 className="audience__title">Para profissionais</h2>
                            <p>
                                Fichas de treino, planos alimentares e a evolução de cada aluno ou paciente,
                                sem planilha nem PDF.
                            </p>
                            <ProfessionalCta config={config} />
                        </li>
                        <li className="card audience">
                            <h2 className="audience__title">Para você que treina</h2>
                            <p>
                                O treino e a dieta do seu profissional no celular, ou o seu próprio treino, de
                                graça.
                            </p>
                            <ClientCta />
                            <p className="muted">O app chega à App Store e ao Google Play em breve.</p>
                        </li>
                    </ul>
                </div>
            </section>

            <section id="profissionais" className="section" aria-labelledby="titulo-profissionais">
                <div className="container">
                    <h2 id="titulo-profissionais">Para personal trainers e nutricionistas</h2>
                    <p className="lead">
                        Monte a prescrição na web, publique para o aluno ou paciente e veja se ele está
                        cumprindo.
                    </p>
                    <ul className="grid">
                        <Feature title="Ficha de treino">
                            Mais de 1.300 exercícios em português, além dos seus, com séries, repetições,
                            carga, descanso e alternativas. O FitHub avisa quando um exercício envolve uma
                            restrição de mobilidade do aluno, e cada edição publicada vira uma versão nova.
                        </Feature>
                        <Feature title="Plano alimentar">
                            Refeições com horário e alimentos da tabela TACO ou seus, com medidas caseiras,
                            macros calculados por refeição e por dia e até duas alternativas por alimento. O
                            plano avisa quando um alimento bate com uma alergia ou restrição do paciente.
                        </Feature>
                        <Feature title="Acompanhamento de quem você atende">
                            A aderência ao treino e à dieta, a evolução da carga, do peso, das medidas e do
                            percentual de gordura, e as avaliações presenciais registradas por você, com o
                            consentimento do aluno ou paciente.
                        </Feature>
                    </ul>

                    <h3 className="subsection-title">Planos para profissionais</h3>
                    <p>
                        O preço segue o número de alunos e pacientes ativos, que são os que têm vínculo ativo
                        com você. Os seus alunos e pacientes usam o app com tudo do Plus, sem pagar nada.
                    </p>
                    <ul className="grid">
                        {professionalPlans.map((plan) => (
                            <PriceCard
                                key={plan.name}
                                name={plan.name}
                                price={formatPrice(plan.priceCents)}
                                period={plan.period}
                            >
                                {plan.summary}
                            </PriceCard>
                        ))}
                    </ul>
                    <p className="muted">
                        Planos pagos em assinatura mensal no cartão de crédito. Para personal e para
                        nutricionista.
                    </p>
                    <ProfessionalCta config={config} />
                </div>
            </section>

            <section id="clientes" className="section section--surface" aria-labelledby="titulo-clientes">
                <div className="container">
                    <h2 id="titulo-clientes">Para quem treina e cuida da alimentação</h2>
                    <p className="lead">
                        Com profissional ou por conta própria, o seu histórico fica com você, não com o
                        profissional.
                    </p>
                    <ul className="grid">
                        <Feature title="Treino e dieta do seu profissional">
                            A ficha do personal e o plano da nutricionista chegam no app. Cada série vem
                            preenchida e grava com um toque, e as refeições do dia ficam na ordem, com
                            horário.
                        </Feature>
                        <Feature title="O básico grátis, sem profissional">
                            Monte a sua ficha, registre treinos e peso, veja os recordes calculados sozinhos e
                            a sua evolução dos últimos 90 dias. O que você registrou continua visível e
                            exportável. A exceção são as fotos: se você passar 6 meses sem entrar no app, elas
                            são apagadas, com aviso por e-mail 30 dias antes.
                        </Feature>
                        <Feature title="Plus, para ir além">
                            Fichas sem limite, medidas e percentual de gordura, fotos de evolução, recordes
                            lançados à mão, o registro das refeições do último plano recebido e os gráficos de
                            todo o período.
                        </Feature>
                    </ul>

                    <h3 className="subsection-title">Planos para você</h3>
                    <ul className="grid">
                        <PriceCard name="Grátis" price={formatPrice(0)}>
                            Para quem treina sem profissional: o básico, sem prazo.
                        </PriceCard>
                        <PriceCard name="Plus" price={formatPrice(clientPlus.monthlyCents)} period="/mês">
                            Ou {formatPrice(clientPlus.yearlyCents)} por ano. Tudo do app, sem limite,
                            assinado pela web.
                        </PriceCard>
                        <PriceCard name="Acompanhado" price={formatPrice(0)}>
                            Com personal ou nutricionista: tudo do Plus enquanto o vínculo durar, pago pelo
                            profissional.
                        </PriceCard>
                    </ul>

                    <div id={APP_SOON_ID} className="callout" tabIndex={-1}>
                        <h3>O app chega às lojas em breve</h3>
                        <p>
                            O FitHub para iPhone e Android ainda não está na App Store nem no Google Play.
                            Quando chegar, é só baixar e criar a conta, ou abrir o convite do seu
                            profissional.
                        </p>
                        <ClientCta />
                    </div>
                </div>
            </section>

            <section id="como-funciona" className="section" aria-labelledby="titulo-como-funciona">
                <div className="container">
                    <h2 id="titulo-como-funciona">Como funciona</h2>
                    <ol className="steps">
                        <li>
                            <h3>O profissional convida</h3>
                            <p>
                                Pela web, por e-mail, link ou código, com a data até quando vai o
                                acompanhamento.
                            </p>
                        </li>
                        <li>
                            <h3>Você aceita</h3>
                            <p>
                                No app, vendo exatamente quais dados vai compartilhar antes de dar o
                                consentimento.
                            </p>
                        </li>
                        <li>
                            <h3>A prescrição chega</h3>
                            <p>O profissional publica a ficha ou o plano, e você registra o que fez.</p>
                        </li>
                        <li>
                            <h3>Os dois acompanham</h3>
                            <p>A evolução aparece para os dois. Você encerra o vínculo quando quiser.</p>
                        </li>
                    </ol>
                </div>
            </section>

            <section
                id="privacidade"
                className="section section--surface"
                aria-labelledby="titulo-privacidade"
            >
                <div className="container">
                    <h2 id="titulo-privacidade">Seus dados de saúde são seus</h2>
                    <ul className="checklist">
                        <li>O profissional só vê os seus dados com o vínculo ativo e o seu consentimento.</li>
                        <li>O personal não vê a sua dieta, e a nutricionista não vê os seus treinos.</li>
                        <li>Encerrado o vínculo, o acesso do profissional acaba na hora.</li>
                        <li>Você baixa os seus dados ou exclui a conta pelo próprio app.</li>
                        <li>Nunca vendemos dados nem os usamos para publicidade.</li>
                    </ul>
                    <p>
                        <a href={PRIVACY_PATH}>Ler a política de privacidade</a>
                    </p>
                </div>
            </section>

            <section id="perguntas" className="section" aria-labelledby="titulo-perguntas">
                <div className="container">
                    <h2 id="titulo-perguntas">Perguntas frequentes</h2>
                    <div className="faq">
                        {FAQ.map((item) => (
                            <details key={item.question}>
                                <summary>{item.question}</summary>
                                <p>{item.answer}</p>
                            </details>
                        ))}
                    </div>
                </div>
            </section>
        </Layout>
    );
}
