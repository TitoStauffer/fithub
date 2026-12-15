// Gerado por scripts/generate.mjs a partir de openapi/account-service.json (DEV-0022). Não edite à mão.

export interface paths {
    "/admin/accounts/billing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Plano em vigor, próxima cobrança e atraso de até 50 contas, com cada conta auditada */
        post: operations["listAdminAccountsBilling"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/accounts/{accountId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Assinatura, Plus e últimas cobranças de uma conta, com a leitura auditada */
        get: operations["readAdminAccountBilling"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/accounts/{accountId}/block": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Se a conta está bloqueada, com o motivo */
        get: operations["readAdminAccountBlock"];
        put?: never;
        /** Bloqueia a conta: desativa o login no Keycloak e encerra as sessões, com o motivo auditado */
        post: operations["blockAdminAccount"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/accounts/{accountId}/unblock": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Desbloqueia a conta: reativa o login no Keycloak, com o motivo auditado */
        post: operations["unblockAdminAccount"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/metrics": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Números do negócio do account-service, só contagens e somas */
        get: operations["readAccountAdminMetrics"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/plan-catalog": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** O catálogo dos planos em vigor e as últimas trocas */
        get: operations["readAdminPlanCatalog"];
        /** Troca os números dos planos, sem reiniciar; a troca fica auditada */
        put: operations["changeAdminPlanCatalog"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/professionals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Profissionais com o registro na situação dada (por padrão, os ainda não conferidos) */
        get: operations["listProfessionalsBySituation"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/professionals/{professionalId}/registration": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Marca o resultado da conferência do registro na consulta pública do conselho */
        post: operations["reviewProfessionalRegistration"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/plus": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** O Plus pago da conta: até quando, se renova e os preços */
        get: operations["getMyPlus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/plus/checkout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cria o checkout do Plus, mensal ou anual, no Asaas e devolve o link de pagamento */
        post: operations["startPlusCheckout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/plus/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Exporta tudo o que o FitHub guarda do Plus da conta: o período pago, os checkouts, as assinaturas e as cobranças */
        get: operations["exportMyPlus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/plus/subscription": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Cancela a assinatura do Plus no Asaas; o período pago continua valendo */
        delete: operations["cancelPlus"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Cadastro de profissional da conta autenticada
         * @description 404 se ainda não houver.
         */
        get: operations["mine"];
        put?: never;
        /**
         * Cadastra a conta autenticada como profissional
         * @description 201 quando cria; 200 quando o mesmo cadastro já existia; 409 quando a conta já tem um cadastro diferente.
         */
        post: operations["register"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/subscription": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Plano e estado da assinatura do profissional da conta autenticada */
        get: operations["getMySubscription"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/subscription/checkout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cria o checkout da assinatura mensal do plano escolhido no Asaas e devolve o link de pagamento */
        post: operations["startSubscriptionCheckout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/subscription/plan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Troca o plano: subir vale na hora, descer no fim do período pago, o Início cancela no Asaas */
        put: operations["changeSubscriptionPlan"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** @description Assinatura, Plus e cobranças de uma conta. */
        AdminAccountBilling: {
            /** @description As últimas cobranças confirmadas (até 10), da mais nova para a mais antiga. */
            payments?: components["schemas"]["AdminPayment"][];
            /** @description O Plus pago pelo cliente; ausente se ele nunca pagou nem tem assinatura viva. */
            plus?: components["schemas"]["AdminPlus"];
            /** @description O cadastro de profissional e a assinatura; ausente se a conta não é profissional. */
            professional?: components["schemas"]["AdminProfessionalPlan"];
        };
        /** @description O bloqueio da conta pelo admin. */
        AdminAccountBlock: {
            /** @description Se a conta está bloqueada: o login fica desativado no Keycloak. */
            blocked?: boolean;
            /**
             * Format: date-time
             * @description Quando a conta foi bloqueada ou desbloqueada; ausente se nunca foi bloqueada.
             */
            changedAt?: string;
            /** @description O estado ainda não chegou ao Keycloak: o desbloqueio está gravado e o login volta assim que o Keycloak responder, com novas tentativas automáticas. */
            pending?: boolean;
            /** @description O motivo do bloqueio em vigor; ausente com a conta desbloqueada. */
            reason?: string;
        };
        AdminAccountBlockRequest: {
            /** @description O motivo, de 1 a 200 caracteres, sem dado de saúde. Fica na auditoria do admin. */
            reason?: string;
        };
        AdminAccountsBillingRequest: {
            /** @description As contas da página da lista do client-service; até 50. */
            accountIds?: string[];
        };
        AdminCharge: {
            /**
             * Format: date
             * @description O vencimento da próxima cobrança; ausente sem assinatura viva ou antes do primeiro pagamento.
             */
            nextChargeOn?: string;
            /** @description Assinatura viva sem período pago valendo. */
            overdue?: boolean;
        };
        /** @description O plano e a cobrança de uma conta da lista. */
        AdminListedBilling: {
            /** Format: uuid */
            accountId?: string;
            /** @description A cobrança do Plus; ausente se a conta nunca teve o Plus pago nem uma assinatura dele. */
            plus?: components["schemas"]["AdminCharge"];
            /** @description O plano e a cobrança do profissional; ausente se a conta não é profissional. */
            professional?: components["schemas"]["AdminListedProfessionalPlan"];
        };
        AdminListedProfessionalPlan: {
            /**
             * Format: date
             * @description O vencimento da próxima cobrança; ausente sem assinatura viva ou antes do primeiro pagamento.
             */
            nextChargeOn?: string;
            /** @description Assinatura viva sem período pago valendo. */
            overdue?: boolean;
            /**
             * @description O plano em vigor agora.
             * @enum {string}
             */
            plan?: "START" | "PROFESSIONAL" | "UNLIMITED";
        };
        AdminMetrics: {
            /** @description Os últimos 12 meses do calendário de São Paulo, do mais antigo ao atual (em curso). */
            months?: components["schemas"]["AdminMonth"][];
            /**
             * Format: int64
             * @description Profissionais cadastrados.
             */
            professionals?: number;
            subscriptions?: components["schemas"]["AdminSubscriptions"];
        };
        /** @description Os números de um mês do calendário de São Paulo. */
        AdminMonth: {
            /**
             * Format: int64
             * @description Assinaturas (profissional e Plus) que terminaram no mês, por qualquer motivo.
             */
            cancellations?: number;
            /**
             * @description O mês, no formato AAAA-MM.
             * @example 2026-11
             */
            month?: string;
            /**
             * Format: int64
             * @description Profissionais cadastrados no mês.
             */
            newProfessionals?: number;
            /**
             * Format: int64
             * @description Assinaturas (profissional e Plus) que começaram no mês.
             */
            newSubscriptions?: number;
            /**
             * Format: int64
             * @description Clientes que pagaram o Plus pela primeira vez no mês.
             */
            plusConversions?: number;
            /**
             * Format: int64
             * @description Profissionais que pagaram pela primeira vez no mês (do Início para um plano pago).
             */
            professionalConversions?: number;
            /** @description Soma das cobranças confirmadas no mês e não estornadas, em reais. */
            revenue?: number;
        };
        AdminPayment: {
            /** Format: date-time */
            confirmedAt?: string;
            /** Format: date */
            dueDate?: string;
            /** @enum {string} */
            product?: "PROFESSIONAL_PLAN" | "PLUS";
            /**
             * @description CONFIRMED, ou REFUNDED se houve estorno ou chargeback.
             * @enum {string}
             */
            status?: "CONFIRMED" | "REFUNDED";
            /** @description Valor cobrado, em reais. */
            value?: number;
        };
        AdminPlanCatalog: {
            /** @description As últimas 20 trocas, da mais nova para a mais antiga. */
            changes?: components["schemas"]["AdminPlanCatalogChange"][];
            /** @description Os números em vigor. */
            plans?: components["schemas"]["AdminPlanCatalogTerms"];
            /**
             * @description A partir de quando o preço novo vale. NEXT_CHARGE: nos checkouts e nas trocas de plano feitos depois da troca e, na assinatura já viva no Asaas, na próxima cobrança: quando ela confirma, a assinatura passa ao preço novo, e a cobrança seguinte vem nele (DEV-0361).
             * @enum {string}
             */
            priceChange?: "NEXT_CHARGE";
        };
        /** @description Uma troca do catálogo, da auditoria do admin. */
        AdminPlanCatalogChange: {
            /** @description O sub do token do admin que trocou. */
            adminId?: string;
            /** Format: date-time */
            changedAt?: string;
            /** @description Os números que a troca gravou. */
            current?: components["schemas"]["AdminPlanCatalogTerms"];
            /** @description Os números de antes da troca. */
            previous?: components["schemas"]["AdminPlanCatalogTerms"];
        };
        /** @description Os números dos três planos do profissional. */
        AdminPlanCatalogTerms: {
            /** @description Profissional. */
            professional: components["schemas"]["AdminPlanTerms"];
            /** @description Início, grátis. */
            start: components["schemas"]["AdminPlanTerms"];
            /** @description Ilimitado. */
            unlimited: components["schemas"]["AdminPlanTerms"];
        };
        /** @description Os números de um plano. */
        AdminPlanTerms: {
            /**
             * Format: int32
             * @description Quantos clientes ativos o plano permite; nulo é sem limite, e zero é aceito.
             */
            maxActiveClients?: number | null;
            /** @description Preço mensal, em reais, com até duas casas: zero no Início, maior que zero nos pagos. */
            price: number;
        };
        AdminPlus: {
            /** @description Se o Plus pago vale agora. */
            active?: boolean;
            /**
             * Format: date-time
             * @description Até quando o Plus está pago; ausente se nunca foi pago.
             */
            paidUntil?: string;
            /**
             * @description O ciclo da assinatura viva do Asaas; ausente sem assinatura ou depois de cancelar.
             * @enum {string}
             */
            renewingCycle?: "MONTHLY" | "YEARLY";
        };
        AdminProfessional: {
            /** Format: date-time */
            createdAt?: string;
            /** Format: uuid */
            id?: string;
            name?: string;
            registration?: components["schemas"]["ProfessionalRegistration"];
            /** @enum {string} */
            situation?: "DECLARED" | "VERIFIED" | "REJECTED";
            /** @enum {string} */
            type?: "PERSONAL" | "NUTRITIONIST";
        };
        AdminProfessionalPlan: {
            /**
             * @description O plano que a assinatura viva do Asaas cobra; ausente sem assinatura viva.
             * @enum {string}
             */
            billingPlan?: "START" | "PROFESSIONAL" | "UNLIMITED";
            /**
             * Format: date-time
             * @description Quando o cadastro de profissional foi feito.
             */
            createdAt?: string;
            /**
             * Format: date-time
             * @description Até quando vale o período pago; ausente se nada foi pago.
             */
            paidUntil?: string;
            /**
             * @description O plano em vigor agora.
             * @enum {string}
             */
            plan?: "START" | "PROFESSIONAL" | "UNLIMITED";
            /**
             * @description A situação do registro no conselho.
             * @enum {string}
             */
            registration?: "DECLARED" | "VERIFIED" | "REJECTED";
            /**
             * @description ACTIVE com o período pago valendo; FREE no Início.
             * @enum {string}
             */
            status?: "ACTIVE" | "FREE";
            /** @enum {string} */
            type?: "PERSONAL" | "NUTRITIONIST";
        };
        /** @description Assinaturas pelo plano em vigor agora. */
        AdminSubscriptions: {
            /**
             * Format: int64
             * @description Clientes com o Plus pago valendo.
             */
            plus?: number;
            /**
             * Format: int64
             * @description Profissionais no Profissional com o período pago valendo.
             */
            professional?: number;
            /**
             * Format: int64
             * @description Profissionais no Início (grátis): sem período pago valendo.
             */
            start?: number;
            /**
             * Format: int64
             * @description Profissionais no Ilimitado com o período pago valendo.
             */
            unlimited?: number;
        };
        ClientPlus: {
            /** @description Se o Plus pago vale agora. */
            active?: boolean;
            /**
             * Format: date-time
             * @description Até quando o Plus está pago, em UTC; nulo se a conta nunca pagou. Depois de um estorno, o instante dele.
             */
            paidUntil?: string | null;
            /** @description Os preços do Plus, mensal e anual. */
            prices?: components["schemas"]["PlusPrice"][];
            /**
             * @description O ciclo da assinatura do Asaas que renova o Plus; nulo sem assinatura ou depois de cancelar, quando o Plus vale só até o paidUntil.
             * @enum {string|null}
             */
            renewingCycle?: "MONTHLY" | "YEARLY" | null;
        };
        PlanChange: {
            /** @description Falso quando a assinatura já pagava o plano pedido: nada mudou. */
            changed?: boolean;
            /**
             * Format: date-time
             * @description Quando o plano pedido passa a valer: agora ao subir, o fim do período pago ao descer ou ao voltar ao Início.
             */
            effectiveAt?: string;
            /**
             * Format: int32
             * @description Limite de clientes ativos do plano pedido; nulo é sem limite. Com mais clientes ativos que ele, valem as travas de clientes acima do limite (DEV-0246).
             */
            maxActiveClients?: number | null;
            /**
             * @description O plano pedido.
             * @enum {string}
             */
            plan?: "START" | "PROFESSIONAL" | "UNLIMITED";
        };
        PlanChangeRequest: {
            /**
             * @description O plano novo: START cancela a assinatura no Asaas; PROFESSIONAL ou UNLIMITED trocam o valor dela.
             * @enum {string}
             */
            plan: "START" | "PROFESSIONAL" | "UNLIMITED";
        };
        PlanOption: {
            /**
             * Format: int32
             * @description Limite de clientes ativos; nulo é sem limite.
             */
            maxActiveClients?: number | null;
            /** @enum {string} */
            plan?: "START" | "PROFESSIONAL" | "UNLIMITED";
            /** @description Preço mensal; zero no Início. */
            price?: number;
        };
        PlusCheckout: {
            /** @description Página de pagamento do Asaas, só com cartão de crédito. */
            checkoutUrl?: string;
            /**
             * @description O ciclo do checkout. Um checkout ainda aberto é reaproveitado com o ciclo dele, mesmo que outro tenha sido pedido.
             * @enum {string}
             */
            cycle?: "MONTHLY" | "YEARLY";
            /** @description Valor da cobrança do ciclo. */
            value?: number;
        };
        PlusCheckoutRequest: {
            /**
             * @description O ciclo da cobrança: MONTHLY ou YEARLY.
             * @enum {string}
             */
            cycle?: "MONTHLY" | "YEARLY";
        };
        /** @description Tudo o que o FitHub guarda do Plus da conta (NFR-01, LGPD art. 18). */
        PlusExport: {
            /** @description Os checkouts do Asaas criados para a conta. */
            checkouts?: components["schemas"]["PlusExportCheckout"][];
            /**
             * Format: date-time
             * @description Até quando o Plus está pago, em UTC; nulo se a conta nunca pagou.
             */
            paidUntil?: string | null;
            /** @description As cobranças confirmadas das assinaturas. */
            payments?: components["schemas"]["PlusExportPayment"][];
            /** @description As assinaturas do Asaas que os checkouts geraram. */
            subscriptions?: components["schemas"]["PlusExportSubscription"][];
            /**
             * Format: date-time
             * @description A última mudança do período pago; nula se a conta nunca pagou.
             */
            updatedAt?: string | null;
        };
        PlusExportCheckout: {
            /** Format: date-time */
            createdAt?: string;
            /** @enum {string} */
            cycle?: "MONTHLY" | "YEARLY";
            /** @description Id do checkout no Asaas. */
            id?: string;
            value?: number;
        };
        PlusExportPayment: {
            /** Format: date-time */
            confirmedAt?: string;
            /** Format: date */
            dueDate?: string;
            /** @description Id da cobrança no Asaas. */
            id?: string;
            /**
             * Format: date-time
             * @description O estorno ou o chargeback; nulo se não houve.
             */
            refundedAt?: string | null;
            subscriptionId?: string;
            value?: number;
        };
        PlusExportSubscription: {
            /** @enum {string} */
            cycle?: "MONTHLY" | "YEARLY";
            /**
             * Format: date-time
             * @description O fim da assinatura; nulo se ela ainda renova.
             */
            endedAt?: string | null;
            /** @description Id da assinatura no Asaas. */
            id?: string;
            /** Format: date-time */
            linkedAt?: string;
        };
        PlusPrice: {
            /** @enum {string} */
            cycle?: "MONTHLY" | "YEARLY";
            /** @description Preço da cobrança do ciclo. */
            price?: number;
        };
        /** @description Erro no formato Problem Details (RFC 9457). */
        Problem: {
            /** @description Mensagem para a pessoa, em português. */
            detail?: string;
            /** @description Campos inválidos; presente só nas respostas 400. */
            errors?: components["schemas"]["ProblemFieldError"][] | null;
            instance?: string | null;
            /**
             * @description Código estável do bloqueio de regra de negócio (403 e 409 de regra), em inglês (DEV-0341). Decida por ele, não pelo title. Código novo pode surgir: trate valor desconhecido como ausente.
             * @enum {string|null}
             */
            reason?: "SELF_REVIEW" | "PROFESSIONAL_ALREADY_REGISTERED" | "SUBSCRIPTION_ACTIVE" | "SUBSCRIPTION_IN_PROGRESS" | "SUBSCRIPTION_NOT_FOUND" | "PLUS_ACTIVE" | "SELF_BLOCK" | "ACCOUNT_ALREADY_BLOCKED" | "ACCOUNT_NOT_BLOCKED" | "ACCOUNT_NOT_BLOCKABLE" | null;
            /** Format: int32 */
            status?: number;
            title?: string;
            /**
             * @description URI do tipo do erro.
             * @example about:blank
             */
            type?: string;
        };
        ProblemFieldError: {
            field?: string;
            message?: string;
        };
        Professional: {
            /** Format: date-time */
            createdAt?: string;
            /** Format: uuid */
            id?: string;
            name?: string;
            /** Format: uuid */
            organizationId?: string;
            registration?: components["schemas"]["ProfessionalRegistration"];
            /**
             * @description PENDING enquanto o papel de profissional não chega ao token; renove a sessão.
             * @enum {string}
             */
            roleStatus?: "PENDING" | "ASSIGNED";
            /** @enum {string} */
            situation?: "DECLARED" | "VERIFIED" | "REJECTED";
            /** @enum {string} */
            type?: "PERSONAL" | "NUTRITIONIST";
        };
        ProfessionalRegistration: {
            category?: string;
            /** @enum {string} */
            council?: "CREF" | "CRN";
            display?: string;
            number?: string;
            state?: string;
        };
        ProfessionalRegistrationRequest: {
            /** @description Categoria do CREF (G ou P). Não se aplica ao CRN. */
            registrationCategory?: string | null;
            registrationNumber: string;
            registrationState: string;
            /** @enum {string} */
            type: "PERSONAL" | "NUTRITIONIST";
        };
        RegistrationReviewRequest: {
            /**
             * @description VERIFIED (confere na consulta pública) ou REJECTED (não confere).
             * @enum {string}
             */
            situation: "VERIFIED" | "REJECTED";
        };
        Subscription: {
            /**
             * @description O plano que a assinatura do Asaas cobra (DEV-0301): diferente do plano em vigor quando a descida está agendada para o fim do período; nulo sem assinatura viva, inclusive depois de voltar ao Início.
             * @enum {string|null}
             */
            billingPlan?: "START" | "PROFESSIONAL" | "UNLIMITED" | null;
            /** @description O valor mensal que a assinatura do Asaas cobra hoje (DEV-0361); nulo sem assinatura viva ou com o valor ainda desconhecido (assinatura anterior à DEV-0361, até a próxima cobrança confirmada). */
            billingValue?: number | null;
            /**
             * Format: int32
             * @description Limite de clientes ativos do plano em vigor; nulo é sem limite.
             */
            maxActiveClients?: number | null;
            /** @description O preço que a assinatura passa a cobrar (DEV-0361): o do plano dela no catálogo, quando o admin o mudou. A assinatura passa a ele quando a próxima cobrança confirmar, e a cobrança seguinte vem nele. Nulo sem assinatura viva ou sem mudança de preço. */
            nextBillingValue?: number | null;
            /**
             * @deprecated
             * @description A oferta do checkout sem plano escolhido, o Ilimitado. Obsoleto: o preço de cada plano vem do catálogo (DEV-0232), e a tela de planos (DEV-0301) deixa de usar este campo.
             */
            offer?: components["schemas"]["SubscriptionOffer"];
            /**
             * Format: date-time
             * @description Até quando o período pago vale; nulo enquanto nada foi pago.
             */
            paidUntil?: string | null;
            /**
             * @description O plano em vigor agora (DEV-0230): o pago enquanto o período pago vale, o START depois.
             * @enum {string}
             */
            plan?: "START" | "PROFESSIONAL" | "UNLIMITED";
            /** @description Os planos, com o preço mensal e o limite de clientes ativos (DEV-0301). */
            plans?: components["schemas"]["PlanOption"][];
            /**
             * @description Situação do registro no conselho (DEV-0231): sem VERIFIED, o Início não libera clientes (FR-60); os planos pagos não exigem a conferência.
             * @enum {string}
             */
            registration?: "DECLARED" | "VERIFIED" | "REJECTED";
            /**
             * @description ACTIVE com período pago valendo; FREE no plano Início.
             * @enum {string}
             */
            status?: "ACTIVE" | "FREE";
        };
        SubscriptionCheckout: {
            /** @description Página de pagamento do Asaas, só com cartão de crédito. */
            checkoutUrl?: string;
            /**
             * @deprecated
             * @description Sempre falso: o preço de lançamento saiu (DEV-0232).
             */
            launchPrice?: boolean;
            /**
             * @description O plano do checkout. Um checkout ainda aberto é reaproveitado com o plano dele, mesmo que outro tenha sido pedido.
             * @enum {string}
             */
            plan?: "START" | "PROFESSIONAL" | "UNLIMITED";
            /** @description Valor mensal do plano. */
            value?: number;
        };
        SubscriptionCheckoutRequest: {
            /**
             * @description O plano pago: PROFESSIONAL ou UNLIMITED. START é grátis e responde 400. Sem corpo ou sem plano vale o UNLIMITED, o plano que a tela atual vende até a escolha de plano (DEV-0301).
             * @enum {string|null}
             */
            plan?: "START" | "PROFESSIONAL" | "UNLIMITED" | null;
        };
        SubscriptionOffer: {
            /**
             * Format: int32
             * @deprecated
             * @description Sempre zero: o preço de lançamento saiu (DEV-0232).
             */
            launchMonths?: number;
            /**
             * @deprecated
             * @description Sempre falso: o preço de lançamento saiu (DEV-0232).
             */
            launchPrice?: boolean;
            /**
             * @deprecated
             * @description O mesmo valor mensal do Ilimitado.
             */
            regularValue?: number;
            /** @description Valor mensal do Ilimitado. */
            value?: number;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listAdminAccountsBilling: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminAccountsBillingRequest"];
            };
        };
        responses: {
            /** @description Uma entrada por conta pedida que tem cadastro de profissional ou o Plus, na ordem do pedido. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminListedBilling"][];
                };
            };
            /** @description Mais de 50 contas. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é admin. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    readAdminAccountBilling: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                accountId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A parte do account-service; vazia se a conta não tem cadastro, Plus nem cobrança. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAccountBilling"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é admin. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    readAdminAccountBlock: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                accountId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description O estado; a conta nunca bloqueada vem desbloqueada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAccountBlock"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é admin. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    blockAdminAccount: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                accountId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminAccountBlockRequest"];
            };
        };
        responses: {
            /** @description A conta bloqueada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAccountBlock"];
                };
            };
            /** @description Sem motivo ou com mais de 200 caracteres. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é admin, ou é a própria conta do admin (SELF_BLOCK). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta já está bloqueada (ACCOUNT_ALREADY_BLOCKED) ou o Keycloak a recusa: conta administrativa ou sem login (ACCOUNT_NOT_BLOCKABLE). Nada é gravado. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O Keycloak não respondeu; nada é gravado e o admin tenta de novo. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    unblockAdminAccount: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                accountId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminAccountBlockRequest"];
            };
        };
        responses: {
            /** @description A conta desbloqueada; com pending, o login volta quando o Keycloak responder. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAccountBlock"];
                };
            };
            /** @description Sem motivo ou com mais de 200 caracteres. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é admin. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não está bloqueada (ACCOUNT_NOT_BLOCKED). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    readAccountAdminMetrics: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Os números de agora e dos últimos 12 meses. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminMetrics"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é admin. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    readAdminPlanCatalog: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description O catálogo e o histórico. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminPlanCatalog"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é admin. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    changeAdminPlanCatalog: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminPlanCatalogTerms"];
            };
        };
        responses: {
            /** @description O catálogo em vigor depois da troca e o histórico. Repetir o catálogo em vigor não muda nada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminPlanCatalog"];
                };
            };
            /** @description Número fora da regra do catálogo (preço negativo, Início pago, plano pago sem preço, plano maior com menos clientes que o anterior) ou campo inválido; cada erro vem em errors[], com o campo (por exemplo, professional.maxActiveClients). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é admin. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listProfessionalsBySituation: {
        parameters: {
            query?: {
                situation?: "DECLARED" | "VERIFIED" | "REJECTED";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Do cadastro mais antigo para o mais novo, até 200. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminProfessional"][];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é admin. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    reviewProfessionalRegistration: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                professionalId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RegistrationReviewRequest"];
            };
        };
        responses: {
            /** @description O profissional como ficou; repetir o mesmo resultado não muda nada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminProfessional"];
                };
            };
            /** @description Resultado ausente ou fora de VERIFIED e REJECTED. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é admin, ou é o próprio profissional (ninguém confere o próprio registro). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Profissional não encontrado. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getMyPlus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description O estado do Plus pago. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientPlus"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não tem o papel de cliente. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    startPlusCheckout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PlusCheckoutRequest"];
            };
        };
        responses: {
            /** @description O checkout, com o link, o ciclo e o valor. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlusCheckout"];
                };
            };
            /** @description Sem ciclo, ou ciclo inválido. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não tem o papel de cliente. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O Plus pago ainda vale, ou já existe assinatura do Plus no Asaas. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    exportMyPlus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Os dados do Plus da conta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlusExport"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não tem o papel de cliente. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    cancelPlus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description O estado do Plus depois do cancelamento. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientPlus"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não tem o papel de cliente. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Não há assinatura do Plus para cancelar. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    mine: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cadastro da conta autenticada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Professional"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta ainda não tem cadastro de profissional. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    register: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProfessionalRegistrationRequest"];
            };
        };
        responses: {
            /** @description O mesmo cadastro já existia. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Professional"];
                };
            };
            /** @description Cadastro criado. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Professional"];
                };
            };
            /** @description Campo inválido; errors[] traz o campo e a mensagem. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta já tem um cadastro com outros dados. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getMySubscription: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A assinatura, com o estado agora. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Subscription"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta ainda não tem cadastro de profissional. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    startSubscriptionCheckout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["SubscriptionCheckoutRequest"];
            };
        };
        responses: {
            /** @description O checkout, com o link, o plano e o valor. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SubscriptionCheckout"];
                };
            };
            /** @description Plano inválido, ou o Início, que é grátis. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta ainda não tem cadastro de profissional. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A assinatura já tem período pago valendo, ou já existe assinatura no Asaas. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    changeSubscriptionPlan: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlanChangeRequest"];
            };
        };
        responses: {
            /** @description A troca, com quando ela vale e o limite novo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanChange"];
                };
            };
            /** @description Sem plano, ou plano inválido. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem token válido. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta ainda não tem cadastro de profissional. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Plano pago sem assinatura no Asaas: a assinatura começa pelo checkout. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
}
