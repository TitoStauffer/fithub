import { useLayoutEffect, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router';

import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/authContext';
import { professionalTerms } from '@/features/auth/professionalTerms';
import { ProtectedRoute } from '@/features/auth/ProtectedRoute';
import { AdminHomePage } from '@/features/admin/AdminHomePage';
import { MetricsPage } from '@/features/admin/MetricsPage';
import { PlansPage } from '@/features/admin/PlansPage';
import { RegistrationsPage } from '@/features/admin/RegistrationsPage';
import { UserDetailPage } from '@/features/admin/UserDetailPage';
import { UsersPage } from '@/features/admin/UsersPage';
import { StartPage } from '@/features/auth/StartPage';
import { AssessmentFormPage } from '@/features/assessments/AssessmentFormPage';
import { ClientDetailPage } from '@/features/clients/ClientDetailPage';
import { ClientsPage } from '@/features/clients/ClientsPage';
import { InvitationsPage } from '@/features/clients/InvitationsPage';
import { ExerciseFormPage } from '@/features/exercises/ExerciseFormPage';
import { ExercisesPage } from '@/features/exercises/ExercisesPage';
import { FoodFormPage } from '@/features/foods/FoodFormPage';
import { FoodsPage } from '@/features/foods/FoodsPage';
import { HomePage } from '@/features/home/HomePage';
import { MealPlanEditorPage } from '@/features/mealPlans/MealPlanEditorPage';
import { ExpiringPlansPage } from '@/features/plans/ExpiringPlansPage';
import { PlanEditorPage } from '@/features/plans/PlanEditorPage';
import { OnboardingPage } from '@/features/onboarding/OnboardingPage';
import { PlusPage } from '@/features/plus/PlusPage';
import { ServiceStatus } from '@/features/status/ServiceStatus';
import { SubscriptionPage } from '@/features/subscription/SubscriptionPage';
import { ThemeChoice } from '@/features/theme/ThemeChoice';
import { applyThemePreference, readThemePreference } from '@/features/theme/themePreference';
import { cn } from '@/lib/utils';

/** Papéis que entram na área do profissional (ADR-007). */
const PROFESSIONAL_ROLES = ['personal', 'nutritionist'] as const;

/**
 * App do profissional: página inicial pública, a área protegida por papel (DEV-0027) e o onboarding de
 * quem ainda não tem cadastro de profissional (DEV-0031). Dentro da área, o menu lateral (DEV-0213, escolha do Tito)
 * leva o nome do FitHub, os itens do papel, a escolha do tema (DEV-0220) e o "Sair"; fora dela, o cabeçalho no topo.
 * A área do admin (`/admin`, DEV-0245) tem o menu dela e fica escondida de quem não tem o papel.
 */
export function App() {
    const { pathname } = useLocation();
    // O tema escolhido vale desde a primeira tela, antes de pintar e antes de o menu lateral aparecer (DEV-0220).
    useLayoutEffect(() => applyThemePreference(readThemePreference()), []);
    const inArea = ['/app', '/admin'].some((area) => pathname === area || pathname.startsWith(`${area}/`));
    // A entrada (DEV-0258) ocupa a tela inteira, com o painel da marca no lugar do cabeçalho.
    const start = pathname === '/';
    return (
        <div className="min-h-screen bg-background font-sans text-foreground">
            {inArea || start ? null : <Header />}
            <Routes>
                <Route path="/" element={<StartPage />} />
                <Route
                    path="/app/*"
                    element={
                        <ProtectedRoute
                            roles={PROFESSIONAL_ROLES}
                            onMissingRole={<Navigate to="/onboarding" replace />}
                        >
                            <ProfessionalArea />
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/onboarding"
                    element={
                        <Page>
                            <ProtectedRoute>
                                <OnboardingPage />
                            </ProtectedRoute>
                        </Page>
                    }
                />
                {/* Área do admin (DEV-0245, ADR-021): sem o papel, a rota se passa por inexistente. */}
                <Route
                    path="/admin/*"
                    element={
                        <ProtectedRoute
                            roles={['admin']}
                            onMissingRole={
                                <>
                                    <Header />
                                    <Page>
                                        <NotFoundPage />
                                    </Page>
                                </>
                            }
                        >
                            <AdminArea />
                        </ProtectedRoute>
                    }
                />
                {/* O Plus do cliente (DEV-0303): toda conta tem o papel client, inclusive a do profissional. */}
                <Route
                    path="/plus"
                    element={
                        <Page>
                            <ProtectedRoute
                                roles={['client']}
                                onMissingRole={
                                    <p role="alert">Esta página é só para quem usa o app do FitHub.</p>
                                }
                            >
                                <PlusPage />
                            </ProtectedRoute>
                        </Page>
                    }
                />
                {/* A volta do checkout do Asaas (FITHUB_PAYMENT_SUCCESS_URL e CANCEL_URL), DEV-0102. */}
                <Route path="/assinatura" element={<SubscriptionReturn />} />
                <Route
                    path="*"
                    element={
                        <Page>
                            <NotFoundPage />
                        </Page>
                    }
                />
            </Routes>
        </div>
    );
}

/** Página fora da área: conteúdo centralizado, com a margem do guia. */
function Page({ children }: { children: ReactNode }) {
    return <main className="mx-auto max-w-3xl space-y-4 px-6 py-10">{children}</main>;
}

function Header() {
    const { status, user, logout } = useAuth();
    return (
        <header className="flex items-center justify-between border-b border-border bg-card px-6 py-4">
            {/* O nome do FitHub é o título de nível 1 de toda página (revisão do PR #413). */}
            <h1 className="text-xl font-bold">
                <Link to="/" className="text-foreground no-underline">
                    FitHub
                </Link>
            </h1>
            {status === 'authenticated' && user ? (
                <div className="flex items-center gap-3">
                    {user.roles.includes('admin') ? (
                        <Link to="/admin" className="text-sm font-semibold">
                            Administração
                        </Link>
                    ) : null}
                    <span className="text-sm text-muted-foreground">{user.name || user.email}</span>
                    <Button variant="outline" size="sm" onClick={() => void logout()}>
                        Sair
                    </Button>
                </div>
            ) : null}
        </header>
    );
}

/** Item do menu lateral: o ativo no destaque suave, os outros no apoio. */
function MenuLink({ to, end, children }: { to: string; end?: boolean; children: ReactNode }) {
    return (
        <NavLink
            to={to}
            end={end}
            className={({ isActive }) =>
                cn(
                    'block rounded-sm px-3 py-2 text-sm font-medium no-underline transition-colors',
                    isActive
                        ? 'bg-accent text-accent-foreground'
                        : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                )
            }
        >
            {children}
        </NavLink>
    );
}

/** Área do profissional (DEV-0043): alunos ou pacientes vinculados, o detalhe de cada um, convites e, para o personal, exercícios. */
function ProfessionalArea() {
    const { user, logout } = useAuth();
    const personal = user?.roles.includes('personal') ?? false;
    const nutritionist = user?.roles.includes('nutritionist') ?? false;
    // "Alunos", "Pacientes" ou "Alunos e pacientes" (DEV-0356); a rota continua /app/clientes.
    const terms = professionalTerms(user?.roles ?? []);
    const onlyNutritionist = (page: ReactNode) => (
        <ProtectedRoute
            roles={['nutritionist']}
            onMissingRole={<p role="alert">Esta área é só para a nutricionista.</p>}
        >
            {page}
        </ProtectedRoute>
    );
    const onlyPersonal = (page: ReactNode) => (
        <ProtectedRoute
            roles={['personal']}
            onMissingRole={<p role="alert">Esta área é só para o personal.</p>}
        >
            {page}
        </ProtectedRoute>
    );
    return (
        <div className="flex min-h-screen flex-col md:flex-row">
            <aside className="flex flex-col gap-6 border-b border-border bg-card px-4 py-6 md:w-60 md:shrink-0 md:border-r md:border-b-0">
                <div className="px-3">
                    <h1 className="text-xl font-bold">
                        <Link to="/app" className="text-foreground no-underline">
                            FitHub
                        </Link>
                    </h1>
                    <h2 className="text-xs font-medium text-muted-foreground">Área do profissional</h2>
                </div>
                <nav aria-label="Área do profissional" className="flex flex-col gap-1">
                    <MenuLink to="/app" end>
                        Início
                    </MenuLink>
                    <MenuLink to="/app/clientes">{terms.Many}</MenuLink>
                    <MenuLink to="/app/convites">Convites</MenuLink>
                    {personal ? <MenuLink to="/app/exercicios">Exercícios</MenuLink> : null}
                    {personal ? <MenuLink to="/app/fichas-vencendo">Fichas vencendo</MenuLink> : null}
                    {nutritionist ? <MenuLink to="/app/alimentos">Alimentos</MenuLink> : null}
                    <MenuLink to="/app/assinatura">Assinatura</MenuLink>
                    {user?.roles.includes('admin') ? <MenuLink to="/admin">Administração</MenuLink> : null}
                </nav>
                <div className="mt-auto space-y-2 border-t border-border px-3 pt-4">
                    <ThemeChoice />
                    <p className="truncate text-sm text-muted-foreground">{user?.name || user?.email}</p>
                    <Button variant="outline" size="sm" onClick={() => void logout()}>
                        Sair
                    </Button>
                </div>
            </aside>
            <main className="min-w-0 flex-1 space-y-4 px-6 py-8 md:px-10">
                <ServiceStatus />
                <Routes>
                    <Route index element={<HomePage />} />
                    <Route path="clientes" element={<ClientsPage />} />
                    <Route path="convites" element={<InvitationsPage />} />
                    <Route path="assinatura" element={<SubscriptionPage />} />
                    <Route path="clientes/:clientId" element={<ClientDetailPage />} />
                    <Route path="clientes/:clientId/avaliacoes/nova" element={<AssessmentFormPage />} />
                    <Route path="exercicios" element={onlyPersonal(<ExercisesPage />)} />
                    <Route path="exercicios/novo" element={onlyPersonal(<ExerciseFormPage />)} />
                    <Route
                        path="exercicios/:exerciseId/editar"
                        element={onlyPersonal(<ExerciseFormPage />)}
                    />
                    <Route path="fichas-vencendo" element={onlyPersonal(<ExpiringPlansPage />)} />
                    <Route path="clientes/:clientId/fichas/nova" element={onlyPersonal(<PlanEditorPage />)} />
                    <Route
                        path="clientes/:clientId/fichas/:planId"
                        element={onlyPersonal(<PlanEditorPage />)}
                    />
                    <Route path="alimentos" element={onlyNutritionist(<FoodsPage />)} />
                    <Route
                        path="clientes/:clientId/planos/novo"
                        element={onlyNutritionist(<MealPlanEditorPage />)}
                    />
                    <Route
                        path="clientes/:clientId/planos/:planId"
                        element={onlyNutritionist(<MealPlanEditorPage />)}
                    />
                    <Route path="alimentos/novo" element={onlyNutritionist(<FoodFormPage />)} />
                    <Route path="alimentos/:foodId/editar" element={onlyNutritionist(<FoodFormPage />)} />
                </Routes>
            </main>
        </div>
    );
}

/**
 * Área do admin (DEV-0245, ADR-021): menu próprio, só para o papel admin. O admin vê conta, plano, assinatura, vínculo
 * e números agregados, nunca dado de saúde; a API de cada serviço recusa `/admin/**` sem o papel (403).
 */
function AdminArea() {
    const { user, logout } = useAuth();
    const professional = user?.roles.some((role) => role === 'personal' || role === 'nutritionist') ?? false;
    return (
        <div className="flex min-h-screen flex-col md:flex-row">
            <aside className="flex flex-col gap-6 border-b border-border bg-card px-4 py-6 md:w-60 md:shrink-0 md:border-r md:border-b-0">
                <div className="px-3">
                    <h1 className="text-xl font-bold">
                        <Link to="/admin" className="text-foreground no-underline">
                            FitHub
                        </Link>
                    </h1>
                    <h2 className="text-xs font-medium text-muted-foreground">Administração</h2>
                </div>
                <nav aria-label="Administração" className="flex flex-col gap-1">
                    <MenuLink to="/admin" end>
                        Início
                    </MenuLink>
                    <MenuLink to="/admin/numeros">Números</MenuLink>
                    <MenuLink to="/admin/usuarios">Usuários</MenuLink>
                    <MenuLink to="/admin/registros">Registros a conferir</MenuLink>
                    <MenuLink to="/admin/planos">Planos</MenuLink>
                    {professional ? <MenuLink to="/app">Área do profissional</MenuLink> : null}
                </nav>
                <div className="mt-auto space-y-2 border-t border-border px-3 pt-4">
                    <ThemeChoice />
                    <p className="truncate text-sm text-muted-foreground">{user?.name || user?.email}</p>
                    <Button variant="outline" size="sm" onClick={() => void logout()}>
                        Sair
                    </Button>
                </div>
            </aside>
            <main className="min-w-0 flex-1 space-y-4 px-6 py-8 md:px-10">
                <Routes>
                    <Route index element={<AdminHomePage />} />
                    <Route path="numeros" element={<MetricsPage />} />
                    <Route path="usuarios" element={<UsersPage />} />
                    <Route path="usuarios/:accountId" element={<UserDetailPage />} />
                    <Route path="registros" element={<RegistrationsPage />} />
                    <Route path="planos" element={<PlansPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                </Routes>
            </main>
        </div>
    );
}

/** A volta do checkout vai para a tela de assinatura, com o retorno (sucesso ou cancelado) na query. */
function SubscriptionReturn() {
    const location = useLocation();
    return <Navigate to={{ pathname: '/app/assinatura', search: location.search }} replace />;
}

function NotFoundPage() {
    return (
        <Card className="space-y-3">
            <CardTitle>Página não encontrada</CardTitle>
            <p className="text-muted-foreground">O endereço não existe ou mudou.</p>
            <Link to="/">Voltar para o início</Link>
        </Card>
    );
}
