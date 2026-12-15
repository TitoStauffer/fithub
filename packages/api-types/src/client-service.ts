// Gerado por scripts/generate.mjs a partir de openapi/client-service.json (DEV-0022). Não edite à mão.

export interface paths {
    "/admin/accounts/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Lista as contas com filtros de tipo, plano e ativo, 50 por página, com a página auditada */
        post: operations["listAdminAccounts"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/accounts/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Busca contas por e-mail exato ou trecho do nome (até 20), com cada conta achada auditada */
        post: operations["searchAdminAccounts"];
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
        /** Nome, e-mail, papéis, vínculos e último acesso de uma conta, com a leitura auditada */
        get: operations["readAdminAccount"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/accounts/{accountId}/invitations/{invitationId}/resend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reenvia por e-mail o convite pendente do profissional, com o motivo: o mesmo convite ganha link e código novos e mais 7 dias, e o link anterior deixa de valer */
        post: operations["resendAdminInvitation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/accounts/{accountId}/plus-courtesy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Concede ao cliente o Plus de cortesia até uma data, com o motivo, sem cobrança; troca a anterior */
        post: operations["grantAdminPlusCourtesy"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/accounts/{accountId}/plus-courtesy/end": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Encerra agora o Plus de cortesia do cliente, com o motivo; o Plus pago, se ainda vale, continua */
        post: operations["endAdminPlusCourtesy"];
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
        /** Números do negócio do client-service, só contagens */
        get: operations["readClientAdminMetrics"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Exclui a conta do cliente e todos os dados dele, sem volta
         * @description Apaga perfil, saúde, avaliações, fotos, vínculos e consentimentos e publica o ContaExcluida para os outros serviços apagarem o que têm. As prescrições ficam com o profissional, sem identificar o cliente (ADR-012). Repetir responde 204.
         */
        delete: operations["deleteAccount"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/assessments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Histórico de avaliações do cliente autenticado */
        get: operations["mine_5"];
        put?: never;
        /** Registra uma avaliação online (autoaferida) do cliente autenticado */
        post: operations["recordOnline"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/assessments/series": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A série histórica da evolução corporal do cliente (todo o histórico, ou de from a to)
         * @description No plano grátis (DEV-0272), a série começa no máximo 90 dias antes de hoje, contando hoje: sem from, começa nesse dia.
         */
        get: operations["getMyBodySeries"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/assessments/{assessmentId}/photos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Fotos de uma avaliação do cliente autenticado */
        get: operations["mine_7"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/assessments/{assessmentId}/photos/{pose}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Exclui a foto da pose; o arquivo sai do bucket */
        delete: operations["delete_1"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/assessments/{assessmentId}/photos/{pose}/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirma o envio da foto da pose (substitui a anterior) */
        post: operations["confirm"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/assessments/{assessmentId}/photos/{pose}/upload-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** URL pré-assinada para enviar a foto da pose (5 minutos) */
        post: operations["uploadUrl"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/assessments/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Exclui uma avaliação do cliente autenticado */
        delete: operations["delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/entitlement": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Plano do cliente da conta autenticada: grátis ou Plus */
        get: operations["getMyEntitlement"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Exporta todos os dados que o client-service tem do cliente
         * @description Perfil, saúde e os aceites do termo do perfil de saúde, avaliações com as fotos (URL temporária de 5 minutos), vínculos com o consentimento de cada um, as leituras da saúde (healthReads) e o registro completo das leituras de dados sensíveis pelos profissionais (accessLog), sem o conteúdo. O app junta com a exportação do training e do nutrition.
         */
        get: operations["export"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Perfil de saúde da conta autenticada */
        get: operations["mine_1"];
        /** Grava o perfil de saúde da conta autenticada (substitui o anterior) */
        put: operations["save_1"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/health/terms": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Termo vigente do perfil de saúde e se a conta já o aceitou (DEV-0179) */
        get: operations["terms"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/me/profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Perfil da conta autenticada */
        get: operations["mine"];
        /** Cria ou atualiza o perfil da conta autenticada */
        put: operations["save"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/invitations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Convites do profissional autenticado, do mais novo para o mais antigo */
        get: operations["mine_4"];
        put?: never;
        /** Cria um convite (por e-mail ou para compartilhar) */
        post: operations["create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/invitations/lookup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Consulta um convite pelo token do link ou pelo código, para a tela de aceite */
        post: operations["lookup"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/invitations/public-lookup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Consulta um convite pelo token do link, sem login, para a tela de entrada (DEV-0229) */
        post: operations["publicLookup"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/invitations/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Cancela um convite do profissional autenticado */
        delete: operations["cancel"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/links": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Vínculos do cliente autenticado, ativos e encerrados */
        get: operations["mine_3"];
        put?: never;
        /** Aceita um convite (ou o código pessoal do profissional) com consentimento */
        post: operations["accept"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/links/{id}/consent": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Aceita o termo de consentimento vigente num vínculo ativo (DEV-0160) */
        post: operations["renewConsent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/links/{id}/end": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Encerra o vínculo (pelo cliente ou pelo profissional que é parte dele) */
        post: operations["end"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/links/{id}/follow-up": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** O profissional muda a data do acompanhamento, inclusive de um vínculo vencido há até 30 dias */
        put: operations["renewFollowUp"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/clients": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Clientes do profissional autenticado com vínculo ativo ou vencido que ainda pode ser renovado */
        get: operations["mine_6"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/clients/{clientId}/assessments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Histórico de avaliações de um cliente com vínculo ativo */
        get: operations["forClient"];
        put?: never;
        /** Registra uma avaliação presencial de um cliente com vínculo ativo */
        post: operations["recordPresential"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/clients/{clientId}/assessments/series": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A série histórica da evolução corporal de um cliente com vínculo ativo */
        get: operations["getClientBodySeries"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/clients/{clientId}/assessments/{assessmentId}/photos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Fotos de uma avaliação de cliente com vínculo ativo */
        get: operations["forClient_1"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/clients/{clientId}/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Perfil de saúde de um cliente com vínculo ativo (cada leitura fica registrada) */
        get: operations["health"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/clients/{clientId}/profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Perfil de um cliente com vínculo ativo */
        get: operations["profile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/invite-code": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Código pessoal do profissional autenticado */
        get: operations["mine_2"];
        put?: never;
        /** Troca o código pessoal; o antigo deixa de valer */
        post: operations["rotate"];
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
        /** @description Informe o token do link ou o código. */
        AcceptInvitationRequest: {
            /** @description Código do convite ou código pessoal do profissional. */
            code?: string | null;
            /** @description Consentimento explícito; precisa ser true. */
            consent?: boolean;
            /** @description Confirma a troca (DEV-0227): encerra o vínculo atual com outro profissional do mesmo tipo no mesmo passo. Sem ela, esse caso responde 409 com currentProfessionalName. */
            replaceCurrent?: boolean | null;
            /** @description Se o personal vê as sessões e os recordes de antes do vínculo (DEV-0228). Obrigatório no convite de personal (400 sem ele); ignorado no de nutricionista. */
            shareTrainingHistory?: boolean | null;
            /**
             * @description Versão do termo que a tela mostrou.
             * @example v4
             */
            termsVersion?: string;
            token?: string | null;
        };
        /** @description Nome, e-mail, papéis, vínculos e último acesso de uma conta. */
        AdminAccount: {
            /** @description O lado cliente da conta; ausente se ela não tem o perfil de cliente. */
            client?: components["schemas"]["AdminAccountClient"];
            /** @description Ausente se o serviço ainda não guardou o e-mail da conta. */
            email?: string;
            /** Format: uuid */
            id?: string;
            /** @description Os vínculos, como cliente e como profissional, do mais novo para o mais antigo. */
            links?: components["schemas"]["AdminAccountLink"][];
            /** @description O nome do perfil de cliente ou do profissional; ausente se só há o e-mail. */
            name?: string;
            /** @description O lado profissional da conta; ausente se ela não é profissional. */
            professional?: components["schemas"]["AdminAccountProfessional"];
        };
        AdminAccountClient: {
            /**
             * Format: date-time
             * @description Quando o perfil de cliente foi criado.
             */
            createdAt?: string;
            /**
             * Format: date
             * @description O dia do último acesso como cliente (São Paulo); ausente se nunca foi registrado.
             */
            lastAccessOn?: string;
            /**
             * @description O plano do cliente agora.
             * @enum {string}
             */
            plan?: "FREE" | "PLUS";
            /** @description A última cortesia do cliente (DEV-0333), valendo ou não; ausente se nunca teve. */
            plusCourtesy?: components["schemas"]["AdminPlusCourtesy"];
            /**
             * @description Por que o cliente tem o Plus; ausente no grátis.
             * @enum {string}
             */
            plusReason?: "LINKED" | "AFTER_LINK" | "PAID" | "COURTESY";
        };
        AdminAccountLink: {
            /**
             * Format: date-time
             * @description Quando foi encerrado; ausente se não foi.
             */
            endedAt?: string;
            /**
             * Format: date
             * @description O último dia do acompanhamento.
             */
            followUpUntil?: string;
            /** Format: uuid */
            id?: string;
            /**
             * Format: uuid
             * @description A outra parte do vínculo.
             */
            otherPartyId?: string;
            /** @description O nome da outra parte; ausente se o cliente não tem mais o perfil. */
            otherPartyName?: string;
            /** @enum {string} */
            professionalType?: "PERSONAL_TRAINER" | "NUTRITIONIST";
            /**
             * @description CLIENT se a conta é o cliente do vínculo; PROFESSIONAL se é o profissional.
             * @enum {string}
             */
            side?: "CLIENT" | "PROFESSIONAL";
            /** Format: date-time */
            startedAt?: string;
            /**
             * @description ACTIVE, EXPIRED (passou da data do acompanhamento) ou ENDED, no dia da leitura.
             * @enum {string}
             */
            state?: "ACTIVE" | "EXPIRED" | "ENDED";
        };
        /** @description Uma página da lista de contas, com até 50. */
        AdminAccountList: {
            accounts?: components["schemas"]["AdminListedAccount"][];
            /** @description Se há outra página depois desta. */
            hasNext?: boolean;
            /** Format: int32 */
            page?: number;
            /**
             * Format: int32
             * @description O tamanho da página.
             */
            pageSize?: number;
        };
        /** @description Os filtros da lista; o filtro ausente é "qualquer". */
        AdminAccountListRequest: {
            /** @description Se acessou hoje ou nos 29 dias anteriores (São Paulo), como cliente ou profissional. */
            active?: boolean;
            /**
             * Format: int32
             * @description A página, a partir de 0 (padrão).
             */
            page?: number;
            /**
             * @description FREE, PLUS (o Plus do cliente) ou PAID (o plano pago do profissional). Com o tipo, o plano daquele lado; sem o tipo, FREE é a conta sem o Plus e sem o plano pago.
             * @enum {string}
             */
            plan?: "FREE" | "PLUS" | "PAID";
            /**
             * @description CREATED_AT (padrão; da mais nova), LAST_ACCESS (do acesso mais recente) ou PAID_UNTIL (do fim do período pago mais próximo; quem nunca pagou no fim).
             * @enum {string}
             */
            sort?: "CREATED_AT" | "LAST_ACCESS" | "PAID_UNTIL";
            /**
             * @description CLIENT (tem o perfil de cliente) ou PROFESSIONAL (tem o cadastro de profissional).
             * @enum {string}
             */
            type?: "CLIENT" | "PROFESSIONAL";
        };
        AdminAccountProfessional: {
            /**
             * Format: date
             * @description O dia do último acesso como profissional; ausente se nunca foi registrado.
             */
            lastAccessOn?: string;
            /** @description Os convites por e-mail ainda pendentes e dentro da validade (DEV-0364), do mais novo para o mais antigo; o admin pode reenviá-los. */
            pendingInvitations?: components["schemas"]["AdminPendingInvitation"][];
            /**
             * Format: date-time
             * @description Quando o cadastro de profissional chegou ao serviço.
             */
            registeredAt?: string;
            /** @enum {string} */
            type?: "PERSONAL_TRAINER" | "NUTRITIONIST";
        };
        AdminAccountSearchRequest: {
            /** @description O e-mail completo (com @, sem diferenciar maiúsculas) ou pelo menos 2 letras do nome. */
            query?: string;
        };
        /** @description Uma conta no resultado da busca. */
        AdminAccountSummary: {
            /** @description Se a conta tem o perfil de cliente. */
            client?: boolean;
            /** @description Ausente se o serviço ainda não guardou o e-mail da conta. */
            email?: string;
            /** Format: uuid */
            id?: string;
            /** @description O nome do perfil de cliente ou do profissional; ausente se só há o e-mail. */
            name?: string;
            /**
             * @description O tipo do profissional; ausente se a conta não é profissional.
             * @enum {string}
             */
            professionalType?: "PERSONAL_TRAINER" | "NUTRITIONIST";
        };
        /** @description Vínculos ativos agora, dentro da data do acompanhamento. */
        AdminActiveLinks: {
            /** Format: int64 */
            nutritionist?: number;
            /** Format: int64 */
            personalTrainer?: number;
        };
        AdminInvitationResendRequest: {
            /** @description O motivo do reenvio, sem dado de saúde. */
            reason: string;
        };
        /** @description O convite reenviado, com o link e o código novos (DEV-0364). */
        AdminInvitationResent: {
            /** @description Se o e-mail saiu; sem ele, o link anterior já não vale e o admin reenvia depois. */
            emailSent?: boolean;
            /** @description O mesmo convite, com a validade nova. */
            invitation?: components["schemas"]["AdminPendingInvitation"];
        };
        /** @description Uma conta da lista. */
        AdminListedAccount: {
            /** @description O lado cliente; ausente se a conta não tem o perfil de cliente. */
            client?: components["schemas"]["AdminListedClient"];
            /**
             * Format: date-time
             * @description A criação mais antiga entre o perfil de cliente e o cadastro de profissional.
             */
            createdAt?: string;
            /** @description Ausente se o serviço ainda não guardou o e-mail da conta. */
            email?: string;
            /** Format: uuid */
            id?: string;
            /**
             * Format: date
             * @description O dia do acesso mais recente, como cliente ou profissional; ausente se nunca houve.
             */
            lastAccessOn?: string;
            /** @description O nome do perfil de cliente ou do profissional. */
            name?: string;
            /** @description O lado profissional; ausente se a conta não é profissional. */
            professional?: components["schemas"]["AdminListedProfessional"];
        };
        AdminListedClient: {
            /**
             * @description O plano do cliente agora: o Plus pelo vínculo, nos 30 dias depois dele ou pago.
             * @enum {string}
             */
            plan?: "FREE" | "PLUS";
        };
        AdminListedProfessional: {
            /** @description Se o período pago vale agora; o plano exato vem do account-service. */
            paid?: boolean;
            /** @enum {string} */
            type?: "PERSONAL_TRAINER" | "NUTRITIONIST";
        };
        AdminMetrics: {
            /**
             * Format: int64
             * @description Clientes que acessaram o app ou a web a partir de activeSince.
             */
            activeClients?: number;
            activeLinks?: components["schemas"]["AdminActiveLinks"];
            /**
             * Format: int64
             * @description Profissionais que acessaram a web ou o app a partir de activeSince.
             */
            activeProfessionals?: number;
            /**
             * Format: date
             * @description Primeiro dia da janela de 30 dias dos ativos (hoje e os 29 anteriores, em São Paulo).
             */
            activeSince?: string;
            /**
             * Format: int64
             * @description Clientes com conta (com o perfil de cliente).
             */
            clients?: number;
            /** @description Os últimos 12 meses do calendário de São Paulo, do mais antigo ao atual (em curso). */
            months?: components["schemas"]["AdminMonth"][];
        };
        /** @description Clientes novos num mês do calendário de São Paulo. */
        AdminMonth: {
            /**
             * @description O mês, no formato AAAA-MM.
             * @example 2026-11
             */
            month?: string;
            /**
             * Format: int64
             * @description Clientes que criaram o perfil no mês.
             */
            newClients?: number;
        };
        /** @description Um convite por e-mail pendente do profissional (DEV-0364). */
        AdminPendingInvitation: {
            /**
             * Format: date-time
             * @description Quando o profissional criou o convite.
             */
            createdAt?: string;
            /** @description O e-mail do convidado. */
            email?: string;
            /**
             * Format: date-time
             * @description Até quando o link e o código do convite valem.
             */
            expiresAt?: string;
            /** Format: uuid */
            id?: string;
        };
        /** @description O Plus de cortesia do cliente, concedido pelo admin (DEV-0333). */
        AdminPlusCourtesy: {
            /** @description Se a cortesia vale agora. */
            active?: boolean;
            /** @description O motivo do encerramento; ausente se não foi encerrada. */
            endReason?: string;
            /**
             * Format: date-time
             * @description Quando foi encerrada antes da data; ausente se não foi.
             */
            endedAt?: string;
            /**
             * Format: date-time
             * @description Quando a cortesia foi concedida.
             */
            grantedAt?: string;
            /** @description O motivo da concessão, escrito pelo admin. */
            reason?: string;
            /**
             * Format: date
             * @description O último dia da cortesia, no calendário de São Paulo.
             */
            until?: string;
        };
        AdminPlusCourtesyEndRequest: {
            /** @description O motivo do encerramento, sem dado de saúde. */
            reason: string;
        };
        AdminPlusCourtesyRequest: {
            /** @description O motivo, sem dado de saúde; o cliente o vê na exportação dos dados dele. */
            reason: string;
            /**
             * Format: date
             * @description O último dia da cortesia (São Paulo): de hoje até 12 meses a partir de hoje.
             */
            until: string;
        };
        Assessment: {
            /** Format: uuid */
            authorId?: string;
            /** @enum {string} */
            authorRole?: "CLIENT" | "PROFESSIONAL";
            /** @description % de gordura de cada origem; vazio quando não há dados para calcular. */
            bodyFat?: components["schemas"]["BodyFatEstimate"][];
            circumferences?: components["schemas"]["Circumferences"];
            /** Format: date-time */
            createdAt?: string;
            /** Format: uuid */
            id?: string;
            /** Format: date */
            measuredOn?: string;
            /**
             * Format: date-time
             * @description Quando as fotos de evolução desta avaliação foram apagadas depois de 6 meses sem entrar no plano grátis (DEV-0298); nulo enquanto não saíram.
             */
            photosErasedForInactivityAt?: string | null;
            /** @enum {string|null} */
            sexForFormulas?: "FEMALE" | "MALE" | null;
            skinfolds?: components["schemas"]["Skinfolds"];
            /** @enum {string} */
            type?: "PRESENTIAL" | "ONLINE";
            weightKg?: number;
        };
        AssessmentRequest: {
            /** @description % de gordura de uma bioimpedância, de 3 a 70. */
            bioimpedanceBodyFatPercent?: number | null;
            circumferences?: components["schemas"]["Circumferences"];
            /** Format: date */
            measuredOn?: string;
            /**
             * @description Sexo usado só nos cálculos de % de gordura.
             * @enum {string|null}
             */
            sexForFormulas?: "FEMALE" | "MALE" | null;
            skinfolds?: components["schemas"]["Skinfolds"];
            /** @description Peso em kg, de 20 a 400. */
            weightKg?: number;
        };
        BodyFatEstimate: {
            /** @enum {string} */
            origin?: "POLLOCK_3" | "POLLOCK_7" | "NAVY" | "BIOIMPEDANCE";
            percent?: number;
        };
        /** @description A série do % de gordura de um método; métodos não se misturam (BR-12). */
        BodyFatSeries: {
            /** @enum {string} */
            origin?: "POLLOCK_3" | "POLLOCK_7" | "NAVY" | "BIOIMPEDANCE";
            points?: components["schemas"]["BodySeriesPoint"][];
        };
        /** @description A série histórica de peso, circunferências e % de gordura por método. */
        BodySeries: {
            /** @description Uma série por método de % de gordura, sem misturar métodos. */
            bodyFat?: components["schemas"]["BodyFatSeries"][];
            /** @description Uma série por circunferência medida (neck, chest, waist, abdomen, hip, arm, forearm, thigh, calf), em cm. */
            circumferences?: {
                [key: string]: components["schemas"]["BodySeriesPoint"][];
            };
            weightKg?: components["schemas"]["BodySeriesPoint"][];
        };
        /** @description Um valor numa data de medição. */
        BodySeriesPoint: {
            /** Format: date */
            date?: string;
            value?: number;
        };
        /** @description Circunferências em cm, todas opcionais. */
        Circumferences: {
            abdomen?: number | null;
            arm?: number | null;
            calf?: number | null;
            chest?: number | null;
            forearm?: number | null;
            hip?: number | null;
            neck?: number | null;
            thigh?: number | null;
            waist?: number | null;
        };
        ClientEntitlement: {
            /**
             * Format: date
             * @description Último dia de acompanhamento entre os vínculos ativos; nulo sem vínculo ativo.
             */
            linkedUntil?: string | null;
            /**
             * @description FREE (grátis) ou PLUS, agora.
             * @enum {string}
             */
            plan?: "FREE" | "PLUS";
            /**
             * Format: date-time
             * @description Até quando vale o Plus fora do vínculo, em UTC: o fim mais tardio entre os 30 dias depois do fim do vínculo, o Plus pago e o de cortesia; ausente sem nenhum deles.
             */
            plusUntil?: string;
            /**
             * @description Por que é Plus: LINKED (vínculo ativo, pago pelo profissional), AFTER_LINK (os 30 dias de Plus depois do fim do vínculo, DEV-0236), PAID (o Plus assinado pelo cliente, DEV-0305) ou COURTESY (o Plus de cortesia do FitHub, DEV-0333); fora do vínculo, vale o que termina mais tarde; ausente no grátis.
             * @enum {string}
             */
            reason?: "LINKED" | "AFTER_LINK" | "PAID" | "COURTESY";
        };
        /** @description Todos os dados que o client-service tem do cliente. */
        ClientExport: {
            /** @description Todas as leituras de dados sensíveis pelos profissionais (saúde, avaliações e fotos). */
            accessLog?: components["schemas"]["ClientExportAccess"][];
            assessments?: components["schemas"]["ClientExportAssessment"][];
            /** @description E-mail da conta guardado para o aviso do fim do acompanhamento (DEV-0244); ausente se o serviço não o tem. */
            email?: string;
            /** Format: date-time */
            exportedAt?: string;
            /** @description Se o cliente tem foto do prato, como o client-service o recebeu do nutrition (DEV-0310), para o aviso e a exclusão por inatividade; ausente se nunca recebeu. */
            hasMealPhotos?: boolean;
            /** @description Ausente se o cliente nunca preencheu o perfil de saúde. */
            health?: components["schemas"]["HealthProfile"];
            /** @description Aceites do termo do perfil de saúde (DEV-0179): versão e momento; vazio se nunca aceitou. */
            healthConsents?: components["schemas"]["HealthConsentExport"][];
            /** @description Só as leituras da saúde; o registro completo está em accessLog. */
            healthReads?: components["schemas"]["ClientExportHealthRead"][];
            /** @description Avisos de que as fotos de evolução sairiam por inatividade no plano grátis (DEV-0298); vazio se nunca houve aviso. */
            inactivePhotosNotices?: components["schemas"]["ClientExportInactivePhotosNotice"][];
            /**
             * Format: date
             * @description Dia do último acesso do cliente ao FitHub, no calendário de São Paulo (DEV-0297); ausente se ainda não foi registrado.
             */
            lastAccessOn?: string;
            links?: components["schemas"]["ClientExportLink"][];
            /**
             * Format: date-time
             * @description Até quando vale o Plus pago, como o client-service o recebeu do account-service (DEV-0305); ausente se o cliente nunca assinou.
             */
            paidPlusUntil?: string;
            /** @description A última cortesia do Plus concedida pelo FitHub (DEV-0333), valendo ou não; ausente se o cliente nunca teve. */
            plusCourtesy?: components["schemas"]["ClientExportPlusCourtesy"];
            /** @description Ausente se a conta ainda não tem perfil. */
            profile?: components["schemas"]["ClientProfile"];
        };
        /** @description Leitura de dado sensível pelo profissional, sem o conteúdo. */
        ClientExportAccess: {
            /** Format: date-time */
            accessedAt?: string;
            /** Format: uuid */
            professionalId?: string;
            professionalName?: string;
            /** @enum {string} */
            resource?: "HEALTH" | "ASSESSMENTS" | "PHOTOS";
        };
        /** @description Avaliação com as fotos, cada uma com a URL temporária. */
        ClientExportAssessment: {
            assessment?: components["schemas"]["Assessment"];
            photos?: components["schemas"]["Photo"][];
        };
        /** @description Consentimento dado no aceite do vínculo. */
        ClientExportConsent: {
            /** Format: date-time */
            grantedAt?: string;
            scope?: ("PROFILE" | "HEALTH" | "ASSESSMENTS" | "PHOTOS")[];
            termsVersion?: string;
        };
        /** @description Leitura do perfil de saúde pelo profissional, sem o conteúdo. */
        ClientExportHealthRead: {
            /** Format: date-time */
            accessedAt?: string;
            /** Format: uuid */
            professionalId?: string;
            professionalName?: string;
        };
        /** @description Aviso das fotos de evolução por inatividade no plano grátis (DEV-0298): o período (dia do último acesso), o dia da exclusão e quando o e-mail saiu. */
        ClientExportInactivePhotosNotice: {
            /** Format: date */
            eraseOn?: string;
            /** Format: date */
            lastAccessOn?: string;
            /**
             * Format: date-time
             * @description Nulo se o envio não foi confirmado.
             */
            sentAt?: string | null;
        };
        /** @description Vínculo, ativo ou encerrado, com o consentimento. */
        ClientExportLink: {
            consent?: components["schemas"]["ClientExportConsent"];
            /** Format: date-time */
            endedAt?: string;
            /** @enum {string} */
            endedBy?: "CLIENT" | "PROFESSIONAL" | "SYSTEM";
            /**
             * Format: date
             * @description Último dia do acompanhamento (DEV-0224), no calendário de America/Sao_Paulo.
             */
            followUpUntil?: string;
            /** Format: uuid */
            id?: string;
            /** Format: uuid */
            professionalId?: string;
            professionalName?: string;
            /** @enum {string} */
            professionalType?: "PERSONAL_TRAINER" | "NUTRITIONIST";
            /** @description Se o personal vê os treinos e os recordes de antes do vínculo, escolhido no aceite (DEV-0228); sempre falso no vínculo com nutricionista. */
            sharesTrainingHistory?: boolean;
            /** Format: date-time */
            startedAt?: string;
            /** @enum {string} */
            status?: "ACTIVE" | "ENDED";
        };
        /** @description O Plus de cortesia concedido pelo FitHub (DEV-0333): até quando, por quê e o encerramento. */
        ClientExportPlusCourtesy: {
            /** @description O motivo do encerramento; ausente se não houve. */
            endReason?: string;
            /**
             * Format: date-time
             * @description O encerramento antes da data; ausente se não houve.
             */
            endedAt?: string;
            /** Format: date-time */
            grantedAt?: string;
            /** @description O motivo da concessão. */
            reason?: string;
            /**
             * Format: date
             * @description O último dia da cortesia, no calendário de São Paulo.
             */
            until?: string;
        };
        /** @description Vínculo visto pelo cliente. */
        ClientLink: {
            /** @description Vínculo ativo com termo aceito numa versão anterior: o cliente precisa aceitar o termo vigente (POST /links/{id}/consent). */
            consentOutdated?: boolean;
            /**
             * @description Versão do último termo de consentimento aceito no vínculo.
             * @example v4
             */
            consentVersion?: string;
            /** Format: date-time */
            endedAt?: string | null;
            /** @enum {string|null} */
            endedBy?: "CLIENT" | "PROFESSIONAL" | "SYSTEM" | null;
            /** @description Vínculo ativo com a data do acompanhamento vencida: o profissional está sem acesso até renovar. */
            expired?: boolean;
            /**
             * Format: date
             * @description Último dia do acompanhamento (DEV-0224), no calendário de America/Sao_Paulo.
             */
            followUpUntil?: string;
            /** Format: uuid */
            id?: string;
            /** Format: uuid */
            professionalId?: string;
            professionalName?: string;
            /** @description O registro do profissional no conselho foi conferido pelo FitHub (DEV-0268, FR-60): o app mostra o selo. Sem conferência, ou com o registro recusado, é false. */
            professionalRegistrationVerified?: boolean;
            /** @enum {string} */
            professionalType?: "PERSONAL_TRAINER" | "NUTRITIONIST";
            /** Format: date-time */
            startedAt?: string;
            /** @enum {string} */
            status?: "ACTIVE" | "ENDED";
        };
        ClientProfile: {
            /**
             * Format: int32
             * @description Idade em anos completos, calculada a partir da data de nascimento.
             */
            age?: number;
            /** Format: date */
            birthDate?: string;
            /** @enum {string} */
            gender?: "FEMALE" | "MALE" | "OTHER" | "PREFER_NOT_TO_SAY";
            /** @enum {string} */
            goal?: "WEIGHT_LOSS" | "HYPERTROPHY" | "CONDITIONING" | "HEALTH" | "OTHER";
            /** Format: int32 */
            heightCm?: number;
            name?: string;
        };
        ClientProfileRequest: {
            /** Format: date */
            birthDate: string;
            /** @enum {string} */
            gender: "FEMALE" | "MALE" | "OTHER" | "PREFER_NOT_TO_SAY";
            /** @enum {string} */
            goal: "WEIGHT_LOSS" | "HYPERTROPHY" | "CONDITIONING" | "HEALTH" | "OTHER";
            /** Format: int32 */
            heightCm: number;
            name: string;
        };
        CreatedInvitation: {
            /** @description Código de 8 caracteres; só aparece nesta resposta. */
            code?: string;
            email?: string | null;
            /** @description Se o e-mail saiu; false sem e-mail ou se o envio falhou. */
            emailSent?: boolean;
            /** Format: date-time */
            expiresAt?: string;
            /**
             * Format: int32
             * @description Por quantos meses o acompanhamento dura a partir do aceite (DEV-0224).
             */
            followUpMonths?: number;
            /** Format: uuid */
            id?: string;
            /** @description Link do convite; só aparece nesta resposta. */
            link?: string;
        };
        /** @description Erro do aceite no formato Problem Details (RFC 9457). */
        CurrentLinkProblem: {
            /** @description Nome do profissional atual do mesmo tipo; presente só quando a troca pode ser confirmada com replaceCurrent. */
            currentProfessionalName?: string | null;
            /** @description Mensagem para a pessoa, em português. */
            detail?: string;
            instance?: string | null;
            /**
             * @description Código estável do bloqueio de regra de negócio (403, 409 de regra e o 410 do convite), em inglês (DEV-0341). Decida por ele, não pelo title. Código novo pode surgir: trate valor desconhecido como ausente.
             * @enum {string|null}
             */
            reason?: "FREE_PLAN_LIMIT" | "TERMS_OUTDATED" | "PROFILE_REQUIRED" | "INVITATION_ALREADY_ACCEPTED" | "PROFESSIONAL_NOT_READY" | "LINK_RENEWAL_CLOSED" | "LINK_ENDED" | "CURRENT_LINK_EXISTS" | "LINK_NOT_ALLOWED" | "INVITATION_EXPIRED" | "PLUS_COURTESY_NOT_ACTIVE" | "HEALTH_PROFILE_NOT_INFORMED" | "INVITATION_NOT_PENDING" | null;
            /** Format: int32 */
            status?: number;
            title?: string;
            /**
             * @description URI do tipo do erro.
             * @example about:blank
             */
            type?: string;
        };
        /** @description Data nova do acompanhamento. */
        FollowUpRequest: {
            /**
             * Format: date
             * @description Último dia do acompanhamento, de hoje até 12 meses à frente (America/Sao_Paulo).
             * @example 2027-02-28
             */
            followUpUntil?: string;
        };
        /** @description Aceite do termo do perfil de saúde. */
        HealthConsentExport: {
            /** Format: date-time */
            grantedAt?: string;
            termsVersion?: string;
        };
        /** @description Termo do perfil de saúde e se a conta já o aceitou (DEV-0179). */
        HealthConsentTerms: {
            accepted?: boolean;
            termsText?: string;
            termsVersion?: string;
        };
        HealthProfile: {
            conditions?: ("DIABETES" | "HYPERTENSION" | "PREGNANCY" | "RECENT_SURGERY" | "OTHER")[];
            notes?: string | null;
            /** Format: date-time */
            updatedAt?: string;
        };
        HealthProfileRequest: {
            /** @description Condições marcadas; repetidas contam uma vez. */
            conditions: ("DIABETES" | "HYPERTENSION" | "PREGNANCY" | "RECENT_SURGERY" | "OTHER")[];
            /** @description Aceite do termo do perfil de saúde; obrigatório (true) enquanto a conta não aceitou a versão vigente (DEV-0179). */
            consent?: boolean | null;
            /** @description Texto livre opcional, até 1000 caracteres. */
            notes?: string;
            /**
             * @description Versão do termo que a tela mostrou, junto com o aceite.
             * @example v1
             */
            termsVersion?: string | null;
        };
        Invitation: {
            /** Format: date-time */
            createdAt?: string;
            email?: string | null;
            /** Format: date-time */
            expiresAt?: string;
            /**
             * Format: int32
             * @description Por quantos meses o acompanhamento dura a partir do aceite (DEV-0224).
             */
            followUpMonths?: number;
            /** Format: uuid */
            id?: string;
            /** @enum {string} */
            state?: "PENDING" | "EXPIRED" | "ACCEPTED" | "CANCELLED";
        };
        /** @description Informe o token do link ou o código. */
        InvitationLookupRequest: {
            code?: string | null;
            token?: string | null;
        };
        InvitationPreview: {
            /**
             * Format: date-time
             * @description Vazio para o código pessoal do profissional, que não vence.
             */
            expiresAt?: string | null;
            /**
             * Format: int32
             * @description Por quantos meses o acompanhamento dura a partir do aceite (DEV-0224); depois disso o profissional perde o acesso, a menos que renove.
             */
            followUpMonths?: number;
            /** @enum {string} */
            kind?: "INVITATION" | "PROFESSIONAL_CODE";
            professionalName?: string;
            /** @description O registro do profissional no conselho foi conferido pelo FitHub (DEV-0268, FR-60): o app mostra o selo. Sem conferência, ou com o registro recusado, é false e nada aparece. */
            professionalRegistrationVerified?: boolean;
            /** @enum {string} */
            professionalType?: "PERSONAL_TRAINER" | "NUTRITIONIST";
            sharedData?: ("PROFILE" | "HEALTH" | "ASSESSMENTS" | "PHOTOS")[];
            /** @description Texto do termo de consentimento. */
            termsText?: string;
            /** @description Versão do termo mostrado; o aceite repete esta versão. */
            termsVersion?: string;
        };
        /** @description Só o token do link (DEV-0229). O código não vale aqui: sem token, o convite não é encontrado. */
        InvitationPublicLookupRequest: {
            token?: string | null;
        };
        InvitationPublicPreview: {
            /** @description O e-mail do convite, para o cadastro abrir com ele; vazio no convite para compartilhar. */
            email?: string | null;
            professionalName?: string;
            /** @enum {string} */
            professionalType?: "PERSONAL_TRAINER" | "NUTRITIONIST";
        };
        InvitationRequest: {
            /**
             * Format: email
             * @description E-mail do cliente; sem ele, o convite volta para o profissional compartilhar.
             */
            email?: string;
            /**
             * Format: int32
             * @description Por quantos meses o acompanhamento dura a partir do aceite, de 1 a 12 (DEV-0224). Sem valor, 3.
             */
            followUpMonths?: number | null;
        };
        InviteCode: {
            /** @description Código pessoal de 8 caracteres. */
            code?: string;
        };
        Link: {
            /**
             * Format: date
             * @description Último dia do acompanhamento (DEV-0224), no calendário de America/Sao_Paulo.
             */
            followUpUntil?: string;
            /** Format: uuid */
            id?: string;
            /** Format: uuid */
            professionalId?: string;
            professionalName?: string;
            /** @description O registro do profissional no conselho foi conferido pelo FitHub (DEV-0268, FR-60): o app mostra o selo. Sem conferência, ou com o registro recusado, é false. */
            professionalRegistrationVerified?: boolean;
            /** @enum {string} */
            professionalType?: "PERSONAL_TRAINER" | "NUTRITIONIST";
            sharedData?: ("PROFILE" | "HEALTH" | "ASSESSMENTS" | "PHOTOS")[];
            /** Format: date-time */
            startedAt?: string;
        };
        /** @description Versão do termo que passou a valer no vínculo. */
        LinkConsent: {
            consentVersion?: string;
            /** Format: uuid */
            id?: string;
        };
        /** @description Data do acompanhamento que passou a valer no vínculo. */
        LinkFollowUp: {
            /** Format: date */
            followUpUntil?: string;
            /** Format: uuid */
            id?: string;
        };
        /** @description Situação do vínculo depois do encerramento. */
        LinkStatus: {
            /** Format: date-time */
            endedAt?: string | null;
            /** @enum {string|null} */
            endedBy?: "CLIENT" | "PROFESSIONAL" | "SYSTEM" | null;
            /** Format: uuid */
            id?: string;
            /** @enum {string} */
            status?: "ACTIVE" | "ENDED";
        };
        Photo: {
            /** Format: date-time */
            expiresAt?: string;
            /** @enum {string} */
            pose?: "FRONT" | "SIDE" | "BACK";
            /** Format: date-time */
            uploadedAt?: string;
            /** Format: uri */
            url?: string;
        };
        PhotoConfirmRequest: {
            uploadId?: string;
        };
        PhotoUpload: {
            /** Format: date-time */
            expiresAt?: string;
            /** @description Repetido na confirmação. */
            uploadId?: string;
            /**
             * Format: uri
             * @description PUT do arquivo, com o mesmo Content-Type.
             */
            uploadUrl?: string;
        };
        PhotoUploadRequest: {
            /** @description image/jpeg ou image/png. */
            contentType?: string;
        };
        /** @description Erro no formato Problem Details (RFC 9457). */
        Problem: {
            /** @description Mensagem para a pessoa, em português. */
            detail?: string;
            /** @description Campos inválidos; presente só nas respostas 400. */
            errors?: components["schemas"]["ProblemFieldError"][] | null;
            instance?: string | null;
            /**
             * @description Código estável do bloqueio de regra de negócio (403, 409 de regra e o 410 do convite), em inglês (DEV-0341). Decida por ele, não pelo title. Código novo pode surgir: trate valor desconhecido como ausente.
             * @enum {string|null}
             */
            reason?: "FREE_PLAN_LIMIT" | "TERMS_OUTDATED" | "PROFILE_REQUIRED" | "INVITATION_ALREADY_ACCEPTED" | "PROFESSIONAL_NOT_READY" | "LINK_RENEWAL_CLOSED" | "LINK_ENDED" | "CURRENT_LINK_EXISTS" | "LINK_NOT_ALLOWED" | "INVITATION_EXPIRED" | "PLUS_COURTESY_NOT_ACTIVE" | "HEALTH_PROFILE_NOT_INFORMED" | "INVITATION_NOT_PENDING" | null;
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
        ProfessionalClient: {
            /** Format: uuid */
            clientId?: string;
            clientName?: string;
            /** @description A data passou: o profissional está sem acesso aos dados do cliente até renovar (PUT /links/{id}/follow-up), o que pode fazer por até 30 dias. */
            expired?: boolean;
            /**
             * Format: date
             * @description Último dia do acompanhamento (DEV-0224), no calendário de America/Sao_Paulo.
             */
            followUpUntil?: string;
            /** Format: uuid */
            linkId?: string;
            /** Format: date-time */
            startedAt?: string;
        };
        /** @description Novo aceite do termo vigente num vínculo ativo. */
        RenewConsentRequest: {
            /** @description Consentimento explícito; precisa ser true. */
            consent?: boolean;
            /**
             * @description Versão do termo que a tela mostrou.
             * @example v4
             */
            termsVersion?: string;
        };
        /** @description Dobras cutâneas em mm, só na avaliação presencial. */
        Skinfolds: {
            abdomen?: number | null;
            chest?: number | null;
            midaxillary?: number | null;
            subscapular?: number | null;
            suprailiac?: number | null;
            thigh?: number | null;
            triceps?: number | null;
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
    listAdminAccounts: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminAccountListRequest"];
            };
        };
        responses: {
            /** @description Uma página da lista, com até 50 contas. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAccountList"];
                };
            };
            /** @description Filtro fora dos valores aceitos ou página negativa. */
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
    searchAdminAccounts: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminAccountSearchRequest"];
            };
        };
        responses: {
            /** @description As contas achadas, em ordem de nome; até 20. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAccountSummary"][];
                };
            };
            /** @description Termo vazio, com menos de 2 letras de nome ou com mais de 320 caracteres. */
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
    readAdminAccount: {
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
            /** @description A parte do client-service no detalhe da conta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAccount"];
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
            /** @description O serviço não conhece a conta: sem perfil, sem cadastro de profissional e sem e-mail. */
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
    resendAdminInvitation: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                accountId: string;
                invitationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminInvitationResendRequest"];
            };
        };
        responses: {
            /** @description O convite reenviado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminInvitationResent"];
                };
            };
            /** @description Motivo vazio ou com mais de 200 caracteres. */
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
            /** @description O convite não existe, é de outro profissional ou não tem e-mail. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O convite foi aceito, venceu ou foi cancelado (INVITATION_NOT_PENDING). */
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
    grantAdminPlusCourtesy: {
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
                "application/json": components["schemas"]["AdminPlusCourtesyRequest"];
            };
        };
        responses: {
            /** @description A cortesia concedida. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminPlusCourtesy"];
                };
            };
            /** @description Sem data, data passada ou além de 12 meses, ou motivo vazio ou com mais de 200 caracteres. */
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
            /** @description A conta não tem o perfil de cliente (PROFILE_REQUIRED): só profissional, excluída ou desconhecida. */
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
    endAdminPlusCourtesy: {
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
                "application/json": components["schemas"]["AdminPlusCourtesyEndRequest"];
            };
        };
        responses: {
            /** @description A cortesia encerrada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminPlusCourtesy"];
                };
            };
            /** @description Motivo vazio ou com mais de 200 caracteres. */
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
            /** @description A conta não tem cortesia valendo (PLUS_COURTESY_NOT_ACTIVE). */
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
    readClientAdminMetrics: {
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
    deleteAccount: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Conta excluída. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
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
    mine_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Da medição mais recente para a mais antiga. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Assessment"][];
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
        };
    };
    recordOnline: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssessmentRequest"];
            };
        };
        responses: {
            /** @description Avaliação registrada. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Assessment"];
                };
            };
            /** @description Campo inválido. */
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
            /** @description No plano grátis, com medidas ou % de gordura (só o peso é aceito); ou sem o papel de cliente. */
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
    getMyBodySeries: {
        parameters: {
            query?: {
                from?: string;
                to?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Peso, circunferências e % de gordura por método. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BodySeries"];
                };
            };
            /** @description Período invertido; o campo vem em errors. */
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
            /** @description Plano grátis e período que começa antes dos últimos 90 dias. */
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
    mine_7: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                assessmentId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Fotos com URLs temporárias de leitura. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Photo"][];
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
            /** @description Avaliação não encontrada (ou de outra pessoa). */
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
    delete_1: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                assessmentId: string;
                pose: "FRONT" | "SIDE" | "BACK";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Foto excluída (ou não havia). */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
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
            /** @description Avaliação não encontrada (ou de outra pessoa). */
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
    confirm: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                assessmentId: string;
                pose: "FRONT" | "SIDE" | "BACK";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PhotoConfirmRequest"];
            };
        };
        responses: {
            /** @description Foto confirmada, com a URL temporária de leitura. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Photo"];
                };
            };
            /** @description Arquivo ausente, de outro tipo ou acima de 10 MB. */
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
            /** @description No plano grátis, que não aceita fotos novas; ou sem o papel de cliente. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Avaliação não encontrada (ou de outra pessoa). */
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
    uploadUrl: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                assessmentId: string;
                pose: "FRONT" | "SIDE" | "BACK";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PhotoUploadRequest"];
            };
        };
        responses: {
            /** @description URL e id do envio. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PhotoUpload"];
                };
            };
            /** @description Tipo de arquivo não aceito. */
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
            /** @description No plano grátis, que não aceita fotos novas; ou sem o papel de cliente. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Avaliação não encontrada (ou de outra pessoa). */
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
    delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Avaliação excluída. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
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
            /** @description Avaliação não encontrada (ou de outra pessoa). */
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
    getMyEntitlement: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description O plano de hoje e o motivo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientEntitlement"];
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
        };
    };
    export: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Os dados do cliente. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientExport"];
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
    mine_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Perfil de saúde da conta autenticada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthProfile"];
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
            /** @description A conta ainda não informou os dados de saúde. */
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
    save_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HealthProfileRequest"];
            };
        };
        responses: {
            /** @description Perfil de saúde gravado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthProfile"];
                };
            };
            /** @description Campo inválido, ou o termo do perfil de saúde ainda não aceito (campo consent); errors[] traz o campo e a mensagem. */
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
            /** @description A conta ainda não tem o perfil do cliente, ou o termo do perfil de saúde mudou depois que a tela o mostrou. */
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
    terms: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description O termo e o aceite da conta. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthConsentTerms"];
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
            /** @description Perfil da conta autenticada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientProfile"];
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
            /** @description A conta ainda não tem perfil. */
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
    save: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClientProfileRequest"];
            };
        };
        responses: {
            /** @description Perfil atualizado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientProfile"];
                };
            };
            /** @description Perfil criado. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientProfile"];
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
        };
    };
    mine_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Convites do profissional. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invitation"][];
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
            /** @description A conta não é profissional. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O cadastro de profissional ainda está sendo processado. */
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
    create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvitationRequest"];
            };
        };
        responses: {
            /** @description Convite criado. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CreatedInvitation"];
                };
            };
            /** @description E-mail inválido ou duração do acompanhamento fora de 1 a 12 meses. */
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
            /** @description A conta não é profissional. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O cadastro de profissional ainda está sendo processado. */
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
    lookup: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvitationLookupRequest"];
            };
        };
        responses: {
            /** @description Quem convida e o que será compartilhado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvitationPreview"];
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
            /** @description Convite ou código não encontrado. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Convite vencido, já usado ou cancelado. */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    publicLookup: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvitationPublicLookupRequest"];
            };
        };
        responses: {
            /** @description Quem convida e o e-mail do convite; nada do vínculo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvitationPublicPreview"];
                };
            };
            /** @description Convite não encontrado (token desconhecido ou ausente). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Convite vencido, já usado ou cancelado. */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    cancel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Convite cancelado (ou já estava). */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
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
            /** @description A conta não é profissional. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Convite não encontrado (ou de outro profissional). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Convite já aceito. */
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
    mine_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Vínculos do cliente, do mais novo para o mais antigo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientLink"][];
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
        };
    };
    accept: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AcceptInvitationRequest"];
            };
        };
        responses: {
            /** @description Vínculo criado e consentimento registrado. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Link"];
                };
            };
            /** @description Sem o consentimento explícito. */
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
            /** @description Convite ou código não encontrado. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Já há vínculo ativo do mesmo tipo (sem replaceCurrent, com currentProfessionalName; com o mesmo profissional, sempre), vínculo consigo mesmo, termo desatualizado ou perfil ainda não criado. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["CurrentLinkProblem"];
                };
            };
            /** @description Convite vencido, já usado ou cancelado. */
            410: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    renewConsent: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RenewConsentRequest"];
            };
        };
        responses: {
            /** @description Termo vigente aceito (ou já estava; aceitar de novo não muda nada). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LinkConsent"];
                };
            };
            /** @description Consentimento não confirmado. */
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
            /** @description Vínculo não encontrado, ou a conta não é o cliente dele. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O termo mudou depois que a tela o mostrou, ou o vínculo foi encerrado. */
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
    end: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Vínculo encerrado (ou já estava; vale o primeiro encerramento). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LinkStatus"];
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
            /** @description Vínculo não encontrado, ou a conta não é parte dele. */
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
    renewFollowUp: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FollowUpRequest"];
            };
        };
        responses: {
            /** @description Data gravada; o acesso do profissional vale até ela. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LinkFollowUp"];
                };
            };
            /** @description Data ausente, no passado ou a mais de 12 meses. */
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
            /** @description Conta sem o papel exigido pela API de vínculos. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Vínculo não encontrado, ou a conta não é o profissional dele. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Vínculo encerrado ou vencido há mais de 30 dias: só um convite novo. */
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
    mine_6: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Vínculos ativos e vencidos há até 30 dias (expired), do mais novo para o mais antigo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProfessionalClient"][];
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
            /** @description A conta não é profissional. */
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
    forClient: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                clientId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Da medição mais recente para a mais antiga. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Assessment"][];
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
            /** @description A conta não é profissional. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo com o cliente. */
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
    recordPresential: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                clientId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssessmentRequest"];
            };
        };
        responses: {
            /** @description Avaliação registrada. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Assessment"];
                };
            };
            /** @description Campo inválido. */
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
            /** @description A conta não é profissional. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo com o cliente. */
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
    getClientBodySeries: {
        parameters: {
            query?: {
                from?: string;
                to?: string;
            };
            header?: never;
            path: {
                clientId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Peso, circunferências e % de gordura por método. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BodySeries"];
                };
            };
            /** @description Período invertido; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é profissional. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo com o cliente. */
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
    forClient_1: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                clientId: string;
                assessmentId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Fotos com URLs temporárias de leitura. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Photo"][];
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
            /** @description A conta não é profissional. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo, ou avaliação de outro cliente. */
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
    health: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                clientId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Perfil de saúde do cliente. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthProfile"];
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
            /** @description A conta não é profissional. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo, ou com vínculo e a saúde ainda não informada (reason HEALTH_PROFILE_NOT_INFORMED, DEV-0360). */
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
    profile: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                clientId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Perfil do cliente. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClientProfile"];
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
            /** @description A conta não é profissional. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo com o cliente (ou ele não existe). */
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
    mine_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Código pessoal. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InviteCode"];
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
            /** @description A conta não é profissional. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O cadastro de profissional ainda está sendo processado. */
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
    rotate: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Código novo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InviteCode"];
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
            /** @description A conta não é profissional. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O cadastro de profissional ainda está sendo processado. */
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
