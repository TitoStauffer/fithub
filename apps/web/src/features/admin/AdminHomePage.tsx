import { Link } from 'react-router';

import { Card, CardTitle } from '@/components/ui/card';

/**
 * Início da área do admin (DEV-0245, ADR-021): diz o que o painel mostra e o que ele nunca mostra, e leva às telas.
 * As telas seguintes do épico entram no menu da área quando existirem.
 */
export function AdminHomePage() {
    return (
        <section className="space-y-4">
            <div>
                <p className="text-sm text-muted-foreground">Administração</p>
                <h2 className="text-2xl font-bold">Painel do admin</h2>
            </div>
            <Card className="space-y-2">
                <CardTitle>O que aparece aqui</CardTitle>
                <p className="text-muted-foreground">
                    Conta, plano, assinatura, vínculo e números do negócio. Dado de saúde nunca aparece:
                    fotos, medidas, avaliações, treino, dieta e os dados do app Saúde ficam só com o cliente e
                    com quem ele autorizou.
                </p>
                <p className="text-muted-foreground">
                    Toda ação sua fica registrada: quando foi, o que mudou e em quem.
                </p>
            </Card>
            <Card className="space-y-2">
                <CardTitle>Números</CardTitle>
                <p className="text-muted-foreground">
                    Contas, ativos, vínculos, assinaturas, receita e a evolução dos últimos 12 meses.
                </p>
                <Link to="/admin/numeros">Ver os números</Link>
            </Card>
            <Card className="space-y-2">
                <CardTitle>Usuários</CardTitle>
                <p className="text-muted-foreground">
                    Busque uma conta pelo e-mail ou pelo nome e veja papéis, plano, pagamentos, vínculos e
                    último acesso.
                </p>
                <Link to="/admin/usuarios">Buscar usuários</Link>
            </Card>
            <Card className="space-y-2">
                <CardTitle>Registros a conferir</CardTitle>
                <p className="text-muted-foreground">
                    Confira o CREF ou o CRN dos profissionais na consulta pública do conselho.
                </p>
                <Link to="/admin/registros">Abrir a fila de registros</Link>
            </Card>
            <Card className="space-y-2">
                <CardTitle>Planos</CardTitle>
                <p className="text-muted-foreground">
                    Mude o preço e o teto de alunos ou pacientes ativos dos planos do profissional e veja o
                    histórico das mudanças.
                </p>
                <Link to="/admin/planos">Ver os planos</Link>
            </Card>
        </section>
    );
}
