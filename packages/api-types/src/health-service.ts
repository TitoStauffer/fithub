// Gerado por scripts/generate.mjs a partir de openapi/health-service.json (DEV-0022). Não edite à mão.

export interface paths {
    "/me/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Exporta todos os dados que o health tem do cliente
         * @description Os aceites dos dados de saúde de cada vínculo e o histórico das mudanças. O app junta com a exportação dos outros serviços.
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
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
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
        /** @description Todos os dados que o health tem do cliente. */
        HealthExport: {
            /** @description Cada mudança dos aceites, da mais antiga para a mais nova. */
            consentHistory?: components["schemas"]["HealthConsentHistoryEntry"][];
            /** @description O aceite dos dados de saúde de cada vínculo, ativo ou não. */
            consents?: components["schemas"]["HealthConsent"][];
            /** Format: date-time */
            exportedAt?: string;
        };
        /** @description Erro no formato Problem Details (RFC 9457). */
        Problem: {
            /** @description Mensagem para a pessoa, em português. */
            detail?: string;
            /** @description Campos inválidos; presente só nas respostas 400. */
            errors?: components["schemas"]["ProblemFieldError"][] | null;
            instance?: string | null;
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
}
