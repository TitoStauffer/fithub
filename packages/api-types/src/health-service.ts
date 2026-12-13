// Gerado por scripts/generate.mjs a partir de openapi/health-service.json (DEV-0022). Não edite à mão.

export interface paths {
    "/clients/{clientId}/health/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * O resumo de saúde de um cliente vinculado, para o profissional
         * @description Exige o vínculo ativo e o aceite dos dados de saúde ligado para este profissional. O personal recebe tudo; a nutricionista, só passos, calorias ativas e sono, sem o aviso de frequência cardíaca. Cada leitura entra na auditoria, sem o conteúdo.
         */
        get: operations["getClientHealthSummary"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Exporta todos os dados que o health tem do cliente
         * @description Os aceites dos dados de saúde de cada vínculo, o histórico das mudanças, os totais diários e as leituras pelos profissionais (accessLog), sem o conteúdo. O app junta com a exportação dos outros serviços.
         */
        get: operations["exportMyHealthData"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/health/consents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** O termo vigente e o aceite de cada vínculo ativo do cliente */
        get: operations["listMyHealthConsents"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/health/consents/{professionalId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Liga ou desliga o aceite dos dados de saúde de um profissional vinculado
         * @description Não encerra o vínculo. Ligar exige a versão vigente do termo; desligar, não.
         */
        put: operations["changeMyHealthConsent"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/health/days": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Grava os totais diários de saúde do cliente
         * @description Lote de até 31 dias. Reenviar não duplica. Dia futuro (mais de um dia à frente de São Paulo) ou de antes dos 13 meses guardados é recusado, e um dia inválido recusa o lote inteiro.
         */
        put: operations["syncMyHealthDays"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/health/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** O resumo de saúde do cliente no período */
        get: operations["getMyHealthSummary"];
        put?: never;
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
        /** @description Um tipo de atividade no dia, sem repetir o tipo. */
        HealthActivity: {
            /** Format: int32 */
            minutes: number;
            /** Format: int32 */
            sessions: number;
            /** @example running */
            type: string;
        };
        /** @description Os minutos de um tipo de atividade por dia com atividades sincronizadas. */
        HealthActivityAverage: {
            /** Format: int32 */
            minutes?: number;
            type?: string;
        };
        /** @description Um tipo de atividade no dia ou no bloco: os minutos e as sessões somados. */
        HealthActivityTotal: {
            /** Format: int32 */
            minutes?: number;
            /** Format: int32 */
            sessions?: number;
            type?: string;
        };
        /** @description Um aviso por regra fixa, sem IA: a última semana do cliente comparada com a base, a média por dia das 4 semanas anteriores dele. As janelas terminam ontem (São Paulo) e o limiar exato já dá o aviso. SLEEP_BELOW_NORMAL: sono total dos últimos 3 dias 15% ou mais abaixo da base, em minutos por dia. ACTIVITY_BELOW_NORMAL: passos da semana 30% ou mais abaixo da base, por dia. RESTING_HEART_RATE_HIGH: frequência cardíaca de repouso dos últimos 3 dias 10% ou mais acima da base, em bpm. DATA_STALE: nenhuma sincronização há 3 dias ou mais, sem current nem baseline. Sem 14 dias com a métrica na base, o aviso daquela métrica não sai. */
        HealthAlert: {
            /**
             * Format: int32
             * @description A média por dia da base, arredondada; ausente em DATA_STALE.
             */
            baseline?: number;
            /**
             * Format: int32
             * @description A média por dia da janela recente, arredondada; ausente em DATA_STALE.
             */
            current?: number;
            /** @enum {string} */
            type?: "SLEEP_BELOW_NORMAL" | "ACTIVITY_BELOW_NORMAL" | "RESTING_HEART_RATE_HIGH" | "DATA_STALE";
        };
        /** @description O aceite dos dados de saúde de um vínculo. */
        HealthConsent: {
            /**
             * Format: date-time
             * @description Quando o aceite mudou pela última vez.
             */
            changedAt?: string | null;
            /** @description Se o profissional vê os dados de saúde. Todo vínculo novo começa desligado. */
            granted?: boolean;
            /**
             * Format: uuid
             * @description O id do vínculo, o mesmo da lista de vínculos do client-service.
             */
            linkId?: string;
            /** Format: uuid */
            professionalId?: string;
            /** @enum {string|null} */
            professionalType?: "PERSONAL_TRAINER" | "NUTRITIONIST" | null;
            /**
             * @description Versão do termo do último aceite ligado.
             * @example v1
             */
            termsVersion?: string | null;
        };
        /** @description Uma mudança do aceite dos dados de saúde. */
        HealthConsentHistoryEntry: {
            granted?: boolean;
            /** Format: uuid */
            linkId?: string;
            /** Format: date-time */
            occurredAt?: string;
            /**
             * @description CLIENT: o cliente mudou; LINK_ENDED: o fim do vínculo desligou.
             * @enum {string}
             */
            origin?: "CLIENT" | "LINK_ENDED";
            /** Format: uuid */
            professionalId?: string;
            /** @example v1 */
            termsVersion?: string | null;
        };
        HealthConsentRequest: {
            granted: boolean;
            /**
             * @description Versão do termo que a tela mostrou; obrigatória para ligar.
             * @example v1
             */
            termsVersion?: string | null;
        };
        /** @description O termo vigente e o aceite de cada vínculo ativo. */
        HealthConsents: {
            consents?: components["schemas"]["HealthConsent"][];
            termsText?: string;
            termsVersion?: string;
        };
        /** @description Os totais de um dia, no fuso do aparelho. Cada métrica é opcional: a que vem substitui a guardada, e a ausente fica como estava. As atividades, quando vêm, substituem a lista do dia. */
        HealthDay: {
            /**
             * Format: int32
             * @description Em kcal.
             */
            activeCalories?: number;
            activities?: components["schemas"]["HealthActivity"][];
            /** Format: date */
            date: string;
            /**
             * Format: int32
             * @description Em metros.
             */
            distanceMeters?: number;
            heartRate?: components["schemas"]["HealthHeartRate"];
            sleep?: components["schemas"]["HealthSleep"];
            /** Format: int32 */
            steps?: number;
        };
        /** @description Um lote de 1 a 31 dias, sem dia repetido. */
        HealthDaysRequest: {
            days: components["schemas"]["HealthDay"][];
        };
        /** @description Todos os dados que o health tem do cliente. */
        HealthExport: {
            /** @description As leituras dos dados de saúde pelos profissionais, da mais nova para a mais antiga. */
            accessLog?: components["schemas"]["HealthExportAccess"][];
            /** @description Cada mudança dos aceites, da mais antiga para a mais nova. */
            consentHistory?: components["schemas"]["HealthConsentHistoryEntry"][];
            /** @description O aceite dos dados de saúde de cada vínculo, ativo ou não. */
            consents?: components["schemas"]["HealthConsent"][];
            /** @description Os totais diários guardados, do dia mais antigo para o mais novo. */
            days?: components["schemas"]["HealthDay"][];
            /** Format: date-time */
            exportedAt?: string;
        };
        /** @description Uma leitura dos dados de saúde por um profissional, sem o conteúdo lido. */
        HealthExportAccess: {
            /** Format: date-time */
            accessedAt?: string;
            /**
             * @description O período lido: WEEK, MONTH ou TWELVE_WEEKS.
             * @enum {string}
             */
            period?: "WEEK" | "MONTH" | "TWELVE_WEEKS";
            /** Format: uuid */
            professionalId?: string;
            /** @enum {string} */
            resource?: "HEALTH_SUMMARY";
        };
        /** @description A frequência cardíaca do dia, em bpm, de 20 a 250. Ao menos um valor; mínima ≤ média ≤ máxima. */
        HealthHeartRate: {
            /** Format: int32 */
            average?: number;
            /** Format: int32 */
            maximum?: number;
            /** Format: int32 */
            minimum?: number;
            /** Format: int32 */
            resting?: number;
        };
        /** @description O sono do dia, em minutos. */
        HealthSleep: {
            /** Format: int32 */
            awakeMinutes?: number;
            /** Format: int32 */
            deepMinutes?: number;
            /** Format: int32 */
            lightMinutes?: number;
            /** Format: int32 */
            remMinutes?: number;
            /** Format: int32 */
            totalMinutes: number;
        };
        /** @description Os totais e as médias de saúde do período. */
        HealthSummary: {
            /** @description Os avisos, sempre sobre a última semana, em qualquer período; lista vazia sem nenhum. A nutricionista não recebe o de frequência cardíaca. */
            alerts?: components["schemas"]["HealthAlert"][];
            averages?: components["schemas"]["HealthSummaryAverages"];
            /**
             * Format: date
             * @description O primeiro dia da janela.
             */
            from?: string;
            /**
             * @description DAY em week e month; WEEK (blocos de 7 dias) em 12w.
             * @enum {string}
             */
            grouping?: "DAY" | "WEEK";
            /**
             * Format: date-time
             * @description O último envio do app, de qualquer dia; ausente se o cliente nunca sincronizou.
             */
            lastSyncedAt?: string;
            /** @enum {string} */
            period?: "week" | "month" | "12w";
            /**
             * Format: date
             * @description O último dia da janela: hoje, em São Paulo.
             */
            to?: string;
            /** @description Um item por dia ou por bloco, do mais antigo para o mais novo, inclusive os sem dado. */
            totals?: components["schemas"]["HealthSummaryTotals"][];
        };
        /** @description As médias por dia do período, cada métrica contando só os dias em que veio. Na frequência cardíaca, a mínima e a máxima são as do período. A métrica sem dado fica fora. Para a nutricionista, só passos, calorias ativas e sono. */
        HealthSummaryAverages: {
            /**
             * Format: int32
             * @description Em kcal.
             */
            activeCalories?: number;
            activities?: components["schemas"]["HealthActivityAverage"][];
            /**
             * Format: int32
             * @description Em metros.
             */
            distanceMeters?: number;
            heartRate?: components["schemas"]["HealthHeartRate"];
            sleep?: components["schemas"]["HealthSleep"];
            /** Format: int32 */
            steps?: number;
        };
        /** @description Os totais de um dia (week e month) ou de um bloco de 7 dias (12w), de from a to. Passos, distância, calorias e atividades são somados; o sono é a média por dia com sono; a frequência cardíaca traz a média das médias e das de repouso, a menor mínima e a maior máxima. A métrica sem dado fica fora. Para a nutricionista, só passos, calorias ativas e sono. */
        HealthSummaryTotals: {
            /**
             * Format: int32
             * @description Em kcal.
             */
            activeCalories?: number;
            activities?: components["schemas"]["HealthActivityTotal"][];
            /**
             * Format: int32
             * @description Em metros.
             */
            distanceMeters?: number;
            /** Format: date */
            from?: string;
            heartRate?: components["schemas"]["HealthHeartRate"];
            sleep?: components["schemas"]["HealthSleep"];
            /** Format: int32 */
            steps?: number;
            /** Format: date */
            to?: string;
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
            reason?: "FREE_PLAN_LIMIT" | "HEALTH_CONSENT_REQUIRED" | "TERMS_OUTDATED" | null;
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
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getClientHealthSummary: {
        parameters: {
            query: {
                /** @description week: os últimos 7 dias, um total por dia; month: os últimos 30 dias, um total por dia; 12w: as últimas 12 semanas, em blocos de 7 dias corridos terminando hoje. Hoje é o dia de São Paulo. No grátis, só week. */
                period: "week" | "month" | "12w";
            };
            header?: never;
            path: {
                clientId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Os totais e as médias do período. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthSummary"];
                };
            };
            /** @description Período fora de week, month e 12w, com o campo em errors[]. */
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
            /** @description A conta não é de profissional; o cliente não ligou o aceite para ele (título "Dados de saúde não liberados"); ou o cliente está no grátis e o período não é week (título "Limite do plano grátis"). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Não há vínculo ativo com o cliente (a resposta não diz se ele existe). */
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
    exportMyHealthData: {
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
                    "application/json": components["schemas"]["HealthExport"];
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
    listMyHealthConsents: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description O termo e os vínculos ativos (a lista pode ser vazia). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthConsents"];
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
    changeMyHealthConsent: {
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
                "application/json": components["schemas"]["HealthConsentRequest"];
            };
        };
        responses: {
            /** @description O aceite como ficou. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthConsent"];
                };
            };
            /** @description Corpo inválido. */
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
            /** @description Não há vínculo ativo deste cliente com o profissional. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O termo dos dados de saúde mudou depois que a tela o mostrou. */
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
    syncMyHealthDays: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HealthDaysRequest"];
            };
        };
        responses: {
            /** @description Lote gravado. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Lote fora das regras, com o campo em errors[]. */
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
            /** @description O token não traz o id de uma conta. */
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
    getMyHealthSummary: {
        parameters: {
            query: {
                /** @description week: os últimos 7 dias, um total por dia; month: os últimos 30 dias, um total por dia; 12w: as últimas 12 semanas, em blocos de 7 dias corridos terminando hoje. Hoje é o dia de São Paulo. No grátis, só week. */
                period: "week" | "month" | "12w";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Os totais e as médias do período. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthSummary"];
                };
            };
            /** @description Período fora de week, month e 12w, com o campo em errors[]. */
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
            /** @description A conta não tem o papel de cliente, ou o período está fora do plano grátis (título "Limite do plano grátis"). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O token não traz o id de uma conta. */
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
}
