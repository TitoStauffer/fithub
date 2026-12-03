import { Navigate } from 'react-router';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

import { useAuth } from './authContext';

/**
 * Primeira tela da web (DEV-0258, decisão do Tito em 02/12/2026, opção A): sem sessão, o painel da marca e, no lugar
 * dos campos, "Entrar" e "Criar conta de profissional", que levam às telas do Keycloak (o realm só aceita
 * Authorization Code + PKCE, ADR-007). Com sessão, vai direto para a área do profissional; quem ainda não se cadastrou
 * como profissional é levado de lá para o onboarding pela guarda da área (`ProtectedRoute`), sem repetir a regra aqui.
 */
export function StartPage() {
    const { status, user, login, register } = useAuth();

    if (status === 'loading') {
        return (
            <p role="status" className="p-8 text-muted-foreground">
                Carregando…
            </p>
        );
    }
    if (status === 'authenticated') {
        // Quem é só admin vai para a fila de registros (DEV-0269); quem é profissional, para a área dele.
        const onlyAdmin =
            user?.roles.includes('admin') &&
            !user.roles.some((role) => role === 'personal' || role === 'nutritionist');
        return <Navigate to={onlyAdmin ? '/admin/registros' : '/app'} replace />;
    }

    return (
        <main className="flex min-h-screen flex-wrap bg-background">
            <section className="flex min-w-0 flex-[1_1_26rem] flex-col justify-between gap-8 bg-primary p-16 text-primary-foreground">
                <p className="text-[22px] font-bold">FitHub</p>
                <div className="flex max-w-[26rem] flex-col gap-4">
                    <h1 className="text-[28px] leading-tight font-bold">
                        Seus clientes, fichas e planos num lugar só.
                    </h1>
                    <p className="text-lg">
                        Para personal trainers e nutricionistas que acompanham pelo app.
                    </p>
                </div>
                <p className="text-sm">É cliente? Use o app no celular.</p>
            </section>
            <section className="flex min-w-0 flex-[1_1_26rem] items-center justify-center px-8 py-16">
                <div className="flex w-full max-w-sm flex-col gap-4">
                    <h2 className="text-[28px] font-bold">Entrar</h2>
                    {status === 'failed' ? (
                        <Alert tone="error">Não foi possível entrar. Tente de novo.</Alert>
                    ) : null}
                    <p className="text-muted-foreground">
                        Entre com o e-mail e a senha da sua conta do FitHub.
                    </p>
                    <Button className="h-12 text-base" onClick={() => void login()}>
                        Entrar
                    </Button>
                    <p className="text-sm text-muted-foreground">
                        Ainda não tem conta?{' '}
                        <button
                            type="button"
                            className="font-semibold text-accent-text underline"
                            onClick={() => void register()}
                        >
                            Criar conta de profissional
                        </button>
                    </p>
                </div>
            </section>
        </main>
    );
}
