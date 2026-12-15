// Gerado por scripts/generate.mjs a partir de openapi/nutrition-service.json (DEV-0022). Não edite à mão.

export interface paths {
    "/clients/{clientId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Dados básicos de um cliente com vínculo ativo */
        get: operations["client"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/{clientId}/food-restrictions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** As restrições alimentares do paciente vinculado */
        get: operations["listFoodRestrictions"];
        put?: never;
        /** Registra uma restrição alimentar ou preferência do paciente */
        post: operations["createFoodRestriction"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/{clientId}/food-restrictions/{restrictionId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Edita a restrição alimentar do paciente */
        put: operations["updateFoodRestriction"];
        post?: never;
        /** Apaga a restrição alimentar do paciente */
        delete: operations["removeFoodRestriction"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/{clientId}/meal-logs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Os registros de refeição do paciente vinculado no período, nos planos da nutricionista (padrão: últimas 4 semanas; no máximo 45 dias) */
        get: operations["listClientMealLogs"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/{clientId}/meal-plans": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Os planos alimentares que a nutricionista criou para o paciente vinculado */
        get: operations["listMealPlans"];
        put?: never;
        /** Cria o plano alimentar do paciente vinculado, em rascunho */
        post: operations["createMealPlan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/{clientId}/progress/nutrition": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A evolução da dieta do paciente vinculado no período (padrão: últimas 4 semanas) */
        get: operations["getClientNutritionProgress"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/clients/{clientId}/progress/nutrition/daily": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * A proteína estimada e a adesão à dieta por dia do paciente vinculado, nos planos da nutricionista
         * @description Exige o vínculo ativo. O personal não tem acesso (BR-03). Cada leitura entra na auditoria, sem os valores.
         */
        get: operations["getClientDailyNutrition"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/foods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Busca na TACO e nos alimentos próprios da nutricionista
         * @description Filtros opcionais, combinados (E lógico). O nome busca por trecho, sem diferenciar maiúsculas nem acentos. Os arquivados ficam de fora. Página a partir de 0, com 20 itens por padrão e até 50.
         */
        get: operations["searchFoods"];
        put?: never;
        /** Cadastra um alimento ou receita própria da nutricionista */
        post: operations["createOwnFood"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/foods/{foodId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Um alimento da TACO ou próprio da nutricionista */
        get: operations["viewFood"];
        /** Edita o alimento ou a receita própria (a receita é recalculada) */
        put: operations["updateOwnFood"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/foods/{foodId}/archive": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Arquiva o alimento próprio: sai da busca, mas continua nos planos */
        post: operations["archiveOwnFood"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/foods/{foodId}/measures": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cadastra uma medida caseira da nutricionista no alimento */
        post: operations["addFoodMeasure"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/foods/{foodId}/measures/{measureId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Apaga uma medida caseira da nutricionista */
        delete: operations["removeFoodMeasure"];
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
         * Exporta todos os dados que o nutrition tem do cliente
         * @description Planos alimentares recebidos (cada versão), registros de refeição com trocas, desvios e a foto do prato (URL temporária de 5 minutos), restrições alimentares e as leituras delas pela nutricionista (accessLog), sem o conteúdo. O app junta com a exportação do client-service e do training.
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
    "/me/food-restrictions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** As restrições alimentares do paciente autenticado */
        get: operations["listMyFoodRestrictions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/meal-logs/{logId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Registra a refeição de hoje; repetir com o mesmo id corrige o registro */
        put: operations["logMyMeal"];
        post?: never;
        /** Apaga o registro da refeição, só no dia em que foi feito */
        delete: operations["removeMyMealLog"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/meal-logs/{logId}/photo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Confirma a foto do prato enviada; a anterior é substituída */
        put: operations["confirmMyMealPhoto"];
        post?: never;
        /** Tira a foto do prato do registro */
        delete: operations["removeMyMealPhoto"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/meal-logs/{logId}/photo/upload-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** URL pré-assinada para enviar a foto do prato (JPEG ou PNG, até 10 MB) */
        post: operations["requestMyMealPhotoUpload"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/meal-plan/today": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** As refeições de hoje: o plano publicado do paciente, com os macros, e os registros do dia */
        get: operations["getMyMealPlanToday"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/meal-plans/{planId}/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** As versões publicadas do plano alimentar que o paciente recebeu */
        get: operations["listMyMealPlanVersions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/meal-plans/{planId}/versions/{number}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Uma versão publicada do plano alimentar que o paciente recebeu, com os macros */
        get: operations["getMyMealPlanVersion"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/progress/nutrition": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A evolução da dieta do paciente no período (padrão: últimas 4 semanas) */
        get: operations["getMyNutritionProgress"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/progress/nutrition/daily": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A proteína estimada e a adesão à dieta por dia do paciente, em todos os planos dele */
        get: operations["getMyDailyNutrition"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/meal-plans/{planId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** O plano alimentar, para a autora (mesmo depois do fim do vínculo) */
        get: operations["getMealPlan"];
        /** Edita o plano alimentar: o rascunho no lugar; o publicado vira a versão seguinte */
        put: operations["updateMealPlan"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/meal-plans/{planId}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Publica o rascunho; o plano ativo anterior do paciente fica substituído */
        post: operations["publishMealPlan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/meal-plans/{planId}/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** As versões do plano alimentar, para a autora */
        get: operations["listMealPlanVersions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/meal-plans/{planId}/versions/{number}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Uma versão do plano alimentar, com os macros, para a autora */
        get: operations["getMealPlanVersion"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/clients/activity": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A última atividade de cada paciente com vínculo ativo, nos planos da nutricionista */
        get: operations["listPatientNutritionActivity"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/professionals/me/clients/adherence": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A adesão de cada paciente com vínculo ativo no período, nos planos da nutricionista (padrão: últimas 4 semanas; no máximo 31 dias) */
        get: operations["listPatientDietAdherence"];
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
        /** @description Uma alternativa escolhida no período e quantas vezes. */
        AlternativeUse: {
            /** Format: uuid */
            foodId?: string;
            foodName?: string;
            /** Format: int64 */
            times?: number;
        };
        /** @description A proteína estimada e a adesão à dieta por dia do período (DEV-0325, FR-69, FR-70), para o painel de saúde. */
        DailyNutrition: {
            /** @description Um item por dia ou por bloco, do mais antigo para o mais novo, inclusive os sem dado. A proteína é uma estimativa pelas refeições marcadas e pelos valores do plano: a parcial conta meia porção (ou a quantidade informada) e a alternativa vale a proteína dela; sem refeição marcada, ausente. A adesão é a mesma da evolução da dieta (feitas sobre prescritas, a parcial pela proporção comida ou meia); sem plano em vigor, ausente. Em 12w, a proteína é a média dos dias com refeição marcada e a adesão soma o bloco. */
            days?: components["schemas"]["DailyNutritionEntry"][];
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
            /** @enum {string} */
            period?: "week" | "month" | "12w";
            /**
             * Format: date
             * @description O último dia da janela: hoje, em São Paulo.
             */
            to?: string;
        };
        /** @description Um dia do período (week e month) ou um bloco de 7 dias (12w), com a proteína estimada e a adesão à dieta. */
        DailyNutritionEntry: {
            /** @description Adesão em %, ausente sem plano no dia. */
            adherence?: number;
            /**
             * Format: date
             * @description O primeiro dia do item.
             */
            from?: string;
            /** @description Proteína estimada em gramas (uma casa). */
            proteinG?: number;
            /**
             * Format: date
             * @description O último dia do item; igual ao from em week e month.
             */
            to?: string;
        };
        /** @description Refeições feitas contra prescritas no período. */
        DietAdherence: {
            days?: components["schemas"]["DietAdherenceDay"][];
            done?: number;
            /** @description Ausente sem refeição prescrita. */
            percent?: number;
            /** Format: int32 */
            prescribed?: number;
        };
        /** @description Um dia do período: o feito e as refeições prescritas. */
        DietAdherenceDay: {
            /** Format: date */
            day?: string;
            /** @description Feita vale 1; parcial vale a proporção comida (DEV-0255) ou 0,5 quando não tem proporção. */
            done?: number;
            /**
             * Format: int32
             * @description Refeições registradas no dia, de qualquer estado (até as prescritas). Com done 0, logged maior que 0 é "não cumpriu" e logged 0 é "sem registro" (DEV-0276).
             */
            logged?: number;
            /** Format: int32 */
            prescribed?: number;
        };
        /** @description Um registro do período com desvio, foto do prato ou a foto apagada por inatividade. */
        DietDeviation: {
            /** Format: date */
            day?: string;
            deviation?: string;
            /** Format: uuid */
            logId?: string;
            mealName?: string;
            /** Format: int32 */
            mealPosition?: number;
            /**
             * Format: date-time
             * @description Quando a foto do prato saiu depois de 6 meses sem entrar no plano grátis (DEV-0311); a tela mostra um aviso no lugar dela.
             */
            photoErasedForInactivityAt?: string;
            /**
             * Format: uri
             * @description URL temporária (5 minutos) para ver a foto do prato.
             */
            photoUrl?: string;
            /** Format: date-time */
            photoUrlExpiresAt?: string;
        };
        /** @description A evolução da dieta no período (FR-57, FR-58). */
        DietProgress: {
            adherence?: components["schemas"]["DietAdherence"];
            /** @description As 10 alternativas mais escolhidas. */
            alternatives?: components["schemas"]["AlternativeUse"][];
            /** @description Do mais novo para o mais antigo. */
            deviations?: components["schemas"]["DietDeviation"][];
            /** Format: date */
            from?: string;
            /** Format: date */
            to?: string;
        };
        /** @description Alimento, com os valores por 100 da unidade base (100 g ou 100 ml). */
        Food: {
            /** @description Se a dona arquivou o próprio: sai da busca, mas continua nos planos. */
            archived?: boolean;
            /**
             * @description G (gramas) ou ML (mililitros).
             * @enum {string}
             */
            baseUnit?: "G" | "ML";
            carbsG?: number;
            energyKcal?: number;
            fatG?: number;
            /** @description Ausente quando a fonte não traz. */
            fiberG?: number;
            /** Format: uuid */
            id?: string;
            /** @enum {string} */
            kind?: "TACO" | "OWN";
            /** @description As medidas caseiras da nutricionista neste alimento (só as dela). */
            measures?: components["schemas"]["FoodMeasure"][];
            name?: string;
            proteinG?: number;
            /** @description Presente só na receita. */
            recipe?: components["schemas"]["Recipe"];
            /** @description Presente só no item importado. */
            source?: components["schemas"]["FoodSource"];
            vegan?: boolean;
        };
        /** @description Alimento próprio. Com recipe, os valores por 100 g e a etiqueta vegano saem dos ingredientes. */
        FoodInput: {
            /**
             * @description G ou ML; a receita é sempre em gramas.
             * @enum {string}
             */
            baseUnit?: "G" | "ML";
            /** @description Por 100, de 0 a 100 g; ignorado na receita. */
            carbsG?: number;
            /** @description Por 100, de 0 a 900 kcal; ignorado na receita. */
            energyKcal?: number;
            /** @description Por 100, de 0 a 100 g; ignorado na receita. */
            fatG?: number;
            /** @description Por 100, opcional. */
            fiberG?: number;
            /** @description De 2 a 120 caracteres. */
            name: string;
            /** @description Por 100, de 0 a 100 g; ignorado na receita. */
            proteinG?: number;
            recipe?: components["schemas"]["RecipeInput"];
            /** @description Ignorado na receita: vegana só se todos os ingredientes forem. */
            vegan?: boolean;
        };
        /** @description Medida caseira da nutricionista e quanto vale na unidade base. */
        FoodMeasure: {
            /** @description Gramas (ou ml) de uma medida. */
            amount?: number;
            /** Format: uuid */
            id?: string;
            name?: string;
        };
        /** @description Medida caseira nova. */
        FoodMeasureInput: {
            /** @description De 0,1 a 2000 g (ou ml). */
            amount: number;
            /** @description De 2 a 40 caracteres. */
            name: string;
        };
        /** @description Página da busca de alimentos. */
        FoodPage: {
            items?: components["schemas"]["FoodSummary"][];
            /** Format: int32 */
            page?: number;
            /** Format: int32 */
            size?: number;
            /**
             * Format: int64
             * @description Quantos alimentos atendem à busca, somando todas as páginas.
             */
            total?: number;
        };
        /** @description Restrição alimentar ou preferência do paciente. */
        FoodRestriction: {
            /** Format: uuid */
            clientId?: string;
            /** Format: date-time */
            createdAt?: string;
            description?: string;
            /** Format: uuid */
            id?: string;
            /**
             * @description ALLERGY e INTOLERANCE geram alerta no plano; PREFERENCE não.
             * @enum {string}
             */
            kind?: "ALLERGY" | "INTOLERANCE" | "PREFERENCE";
            /** @description Termos procurados no nome dos alimentos. */
            terms?: string[];
            /** Format: date-time */
            updatedAt?: string;
        };
        /** @description Tipo, descrição (2 a 200) e de 1 a 10 termos (2 a 40 cada). */
        FoodRestrictionInput: {
            description: string;
            /** @enum {string} */
            kind: "ALLERGY" | "INTOLERANCE" | "PREFERENCE";
            terms: string[];
        };
        /** @description Origem do item importado, para o crédito. */
        FoodSource: {
            externalId?: string;
            name?: string;
        };
        /** @description Alimento no resultado da busca, com os valores por 100. */
        FoodSummary: {
            /** @enum {string} */
            baseUnit?: "G" | "ML";
            carbsG?: number;
            energyKcal?: number;
            fatG?: number;
            fiberG?: number;
            /** Format: uuid */
            id?: string;
            /** @enum {string} */
            kind?: "TACO" | "OWN";
            name?: string;
            proteinG?: number;
            /** @description Se é uma receita da nutricionista. */
            recipe?: boolean;
            vegan?: boolean;
        };
        /** @description Dados básicos do cliente vinculado. */
        LinkedClient: {
            /** Format: date */
            birthDate?: string | null;
            /** Format: uuid */
            clientId?: string;
            gender?: string | null;
            name?: string;
        };
        /** @description Refeição do plano, com os alimentos e a soma dos macros. */
        Meal: {
            items?: components["schemas"]["MealItem"][];
            name?: string;
            note?: string;
            /** Format: int32 */
            position?: number;
            /** @description Horário sugerido (HH:MM). */
            suggestedTime?: string;
            total?: components["schemas"]["NutrientAmounts"];
        };
        /** @description Nome (2 a 60), horário opcional (HH:MM), observação e até 30 alimentos. */
        MealInput: {
            items?: components["schemas"]["MealItemInput"][];
            name: string;
            note?: string;
            /**
             * @description HH:MM
             * @example 07:30
             */
            suggestedTime?: string;
        };
        /** @description Alimento da refeição, com a quantidade e os macros dela. */
        MealItem: {
            /** @description Alergias e intolerâncias do paciente que o alimento dispara; nunca bloqueia (BR-11). */
            alerts?: components["schemas"]["MealItemAlert"][];
            /** @description Até 2 trocas possíveis: a secundária e a terciária, na ordem. */
            alternatives?: components["schemas"]["MealItemAlternative"][];
            /** @description Quantidade na unidade base. */
            amount?: number;
            /**
             * @description G (gramas) ou ML (mililitros).
             * @enum {string}
             */
            baseUnit?: "G" | "ML";
            /** Format: uuid */
            foodId?: string;
            foodName?: string;
            measureCount?: number;
            /**
             * Format: uuid
             * @description A medida caseira usada para exibir.
             */
            measureId?: string;
            measureName?: string;
            nutrients?: components["schemas"]["NutrientAmounts"];
        };
        /** @description Restrição do paciente cujo termo aparece no alimento ou num ingrediente da receita. */
        MealItemAlert: {
            description?: string;
            /**
             * @description ALLERGY ou INTOLERANCE.
             * @enum {string}
             */
            kind?: "ALLERGY" | "INTOLERANCE" | "PREFERENCE";
            /** Format: uuid */
            restrictionId?: string;
        };
        /** @description Troca possível do alimento, com a diferença para o principal. */
        MealItemAlternative: {
            /** @description Alergias e intolerâncias do paciente que a alternativa dispara. */
            alerts?: components["schemas"]["MealItemAlert"][];
            /** @description Quantidade na unidade base. */
            amount?: number;
            /**
             * @description G (gramas) ou ML (mililitros).
             * @enum {string}
             */
            baseUnit?: "G" | "ML";
            /** @description Alternativa menos principal, com sinal: positivo é a mais na alternativa. */
            difference?: components["schemas"]["NutrientAmounts"];
            /** Format: uuid */
            foodId?: string;
            foodName?: string;
            nutrients?: components["schemas"]["NutrientAmounts"];
        };
        /** @description O alimento da alternativa e a quantidade (0,1 a 5000). */
        MealItemAlternativeInput: {
            amount: number;
            /** Format: uuid */
            foodId: string;
        };
        /** @description O alimento e a quantidade (0,1 a 5000), ou a medida caseira e quantas (a quantidade vem dela). */
        MealItemInput: {
            /** @description Até 2 alternativas, sem repetir o alimento principal nem a outra. */
            alternatives?: components["schemas"]["MealItemAlternativeInput"][];
            amount?: number;
            /** Format: uuid */
            foodId: string;
            measureCount?: number;
            /** Format: uuid */
            measureId?: string;
        };
        /** @description Registro de uma refeição do plano num dia. */
        MealLog: {
            /** Format: date-time */
            createdAt?: string;
            /** @description O desvio em texto livre. */
            deviation?: string;
            /** @description A proporção comida da refeição (0 a 1), a média dos alimentos. Ausente sem porções: a parcial sem porção vale metade na aderência. */
            eatenFraction?: number;
            /** Format: uuid */
            id?: string;
            /**
             * Format: date
             * @description O dia do registro (America/Sao_Paulo).
             */
            loggedOn?: string;
            /** Format: int32 */
            mealPosition?: number;
            /**
             * Format: date-time
             * @description Quando a foto do prato saiu depois de 6 meses sem entrar no plano grátis (DEV-0311); a tela mostra um aviso no lugar dela.
             */
            photoErasedForInactivityAt?: string;
            /**
             * Format: uri
             * @description URL temporária (5 minutos) para ver a foto do prato.
             */
            photoUrl?: string;
            /** Format: date-time */
            photoUrlExpiresAt?: string;
            /** Format: uuid */
            planId?: string;
            /** @description Na parcial, a quantidade comida dos alimentos que mudaram; o ausente foi comido como prescrito. */
            portions?: components["schemas"]["MealPortion"][];
            /**
             * @description DONE (comi tudo), PARTIAL (parcial) ou SKIPPED (não comi).
             * @enum {string}
             */
            status?: "DONE" | "PARTIAL" | "SKIPPED";
            /** @description As alternativas usadas; o alimento ausente aqui foi o principal. */
            substitutions?: components["schemas"]["MealLogSubstitution"][];
            /** Format: date-time */
            updatedAt?: string;
            /**
             * Format: int32
             * @description A versão do plano em que o registro foi feito.
             */
            version?: number;
        };
        /** @description Registro ou correção da refeição de hoje. */
        MealLogInput: {
            /** @description O desvio em texto livre, até 500 caracteres. */
            deviation?: string;
            /** Format: int32 */
            mealPosition: number;
            /** Format: uuid */
            planId: string;
            /** @description Só na parcial: quanto foi comido dos alimentos que mudaram (DEV-0255). Opcional. */
            portions?: components["schemas"]["MealPortion"][];
            /** @enum {string} */
            status: "DONE" | "PARTIAL" | "SKIPPED";
            /** @description Só na refeição feita ou parcial. */
            substitutions?: components["schemas"]["MealLogSubstitution"][];
        };
        /** @description A alternativa usada num alimento da refeição. */
        MealLogSubstitution: {
            /**
             * Format: int32
             * @description 0 para a secundária, 1 para a terciária.
             */
            alternative?: number;
            /**
             * Format: int32
             * @description A posição do alimento na refeição.
             */
            itemPosition?: number;
        };
        /** @description O id do envio que a URL pré-assinada recebeu. */
        MealPhotoConfirmation: {
            uploadId: string;
        };
        /** @description URL pré-assinada (5 minutos) para enviar a foto e o id do envio. */
        MealPhotoUpload: {
            /** Format: date-time */
            expiresAt?: string;
            uploadId?: string;
            /** Format: uri */
            uploadUrl?: string;
        };
        /** @description O tipo da foto: image/jpeg ou image/png. */
        MealPhotoUploadRequest: {
            contentType: string;
        };
        /** @description Plano alimentar, com as refeições e os macros do dia. */
        MealPlan: {
            /** Format: uuid */
            clientId?: string;
            /** Format: date-time */
            createdAt?: string;
            /** @description A soma das refeições. */
            day?: components["schemas"]["NutrientAmounts"];
            /** Format: uuid */
            id?: string;
            meals?: components["schemas"]["Meal"][];
            name?: string;
            note?: string;
            /** Format: date-time */
            publishedAt?: string;
            /** Format: date */
            startsOn?: string;
            /**
             * @description DRAFT, PUBLISHED (o ativo) ou REPLACED.
             * @enum {string}
             */
            status?: "DRAFT" | "PUBLISHED" | "REPLACED";
            /** @description As metas do dia; ausente sem meta e sempre ausente para o paciente (DEV-0277). */
            targets?: components["schemas"]["MealPlanTargets"];
            /** Format: date-time */
            updatedAt?: string;
            /** Format: int32 */
            version?: number;
        };
        /** @description Nome (2 a 80), início, observação (até 500) e de 1 a 10 refeições. */
        MealPlanInput: {
            /**
             * Format: int32
             * @description A versão em que a edição se baseou; obrigatória para editar o plano publicado.
             */
            baseVersion?: number;
            meals: components["schemas"]["MealInput"][];
            name: string;
            note?: string;
            /** Format: date */
            startsOn: string;
            /** @description As metas do dia (DEV-0277); sem o objeto, o plano fica sem meta. */
            targets?: components["schemas"]["MealPlanTargets"];
        };
        /** @description Metas do dia (DEV-0277), todas opcionais: kcal de 1 a 10000; gramas maiores que zero e até 1000, com uma casa. Só a nutricionista vê. */
        MealPlanTargets: {
            carbsG?: number;
            fatG?: number;
            /** Format: int32 */
            kcal?: number;
            proteinG?: number;
        };
        /** @description O plano publicado do paciente e os registros de hoje. */
        MealPlanToday: {
            logs?: components["schemas"]["MealLog"][];
            plan?: components["schemas"]["MealPlan"];
        };
        /** @description Uma versão do plano: número, nome e publicação. */
        MealPlanVersionSummary: {
            name?: string;
            /** Format: int32 */
            number?: number;
            /**
             * Format: date-time
             * @description Ausente no rascunho.
             */
            publishedAt?: string;
        };
        /** @description Quanto foi comido de um alimento da refeição parcial (DEV-0255). */
        MealPortion: {
            /** @description Na unidade base do alimento escolhido (g ou ml), de 0 até a quantidade prescrita dele (a do principal ou a da alternativa usada). */
            amount?: number;
            /**
             * Format: int32
             * @description A posição do alimento na refeição.
             */
            itemPosition?: number;
        };
        /** @description Energia e nutrientes de uma porção, com 1 casa decimal. */
        NutrientAmounts: {
            carbsG?: number;
            energyKcal?: number;
            fatG?: number;
            /** @description Ausente quando algum alimento da soma não traz a fibra. */
            fiberG?: number;
            proteinG?: number;
        };
        /** @description Todos os dados que o nutrition tem do cliente. */
        NutritionExport: {
            /** @description Leituras das restrições alimentares pela nutricionista (DEV-0171), sem o conteúdo. */
            accessLog?: components["schemas"]["NutritionExportAccess"][];
            /** Format: date-time */
            exportedAt?: string;
            /** @description Registros de refeição, com a foto do prato por URL temporária quando houver. */
            logs?: components["schemas"]["MealLog"][];
            /** @description Cada versão recebida de cada plano alimentar, com refeições, alimentos e macros. */
            planVersions?: components["schemas"]["MealPlan"][];
            restrictions?: components["schemas"]["FoodRestriction"][];
        };
        /** @description Leitura de dado sensível pela nutricionista, sem o conteúdo. */
        NutritionExportAccess: {
            /** Format: date-time */
            accessedAt?: string;
            /** Format: uuid */
            professionalId?: string;
            /** @enum {string} */
            resource?: "FOOD_RESTRICTIONS" | "MEAL_DEVIATIONS" | "MEAL_LOGS" | "DAILY_NUTRITION";
        };
        /** @description A última atividade de um paciente vinculado. */
        PatientActivity: {
            /** Format: uuid */
            clientId?: string;
            /**
             * Format: date-time
             * @description O último registro de refeição nos planos da nutricionista; ausente se não houver.
             */
            lastActivityAt?: string;
        };
        /** @description A adesão de um paciente vinculado no período. */
        PatientDietAdherence: {
            /** Format: uuid */
            clientId?: string;
            /** @description Feita vale 1, parcial 0,5. */
            done?: number;
            /** @description Ausente sem refeição prescrita. */
            percent?: number;
            /** Format: int32 */
            prescribed?: number;
        };
        /** @description Erro no formato Problem Details (RFC 9457). */
        Problem: {
            detail?: string;
            instance?: string | null;
            /**
             * @description Código estável do bloqueio de regra de negócio (403 e 409 de regra), em inglês (DEV-0341). Decida por ele, não pelo title. Código novo pode surgir: trate valor desconhecido como ausente.
             * @enum {string|null}
             */
            reason?: "FREE_PLAN_LIMIT" | "SUBSCRIPTION_EXPIRED" | "ACTIVE_CLIENT_LIMIT" | "MEAL_PLAN_STATE_CONFLICT" | "MEAL_PLAN_EDIT_CONFLICT" | "MEAL_LOG_CONFLICT" | null;
            /** Format: int32 */
            status?: number;
            title?: string;
            type?: string;
        };
        /** @description Ingredientes e rendimento; os valores por 100 g saem deles. */
        Recipe: {
            ingredients?: components["schemas"]["RecipeIngredient"][];
            yieldGrams?: number;
        };
        /** @description Ingrediente da receita: o alimento e a quantidade. */
        RecipeIngredient: {
            /** @description De 0,1 a 5000 g (ou ml). */
            amount: number;
            /** Format: uuid */
            foodId: string;
        };
        /** @description Ingredientes (1 a 30) e o rendimento total. */
        RecipeInput: {
            ingredients: components["schemas"]["RecipeIngredient"][];
            /** @description Em gramas, de 1 a 20000. */
            yieldGrams: number;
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
    client: {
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
            /** @description Cliente vinculado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LinkedClient"];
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
            /** @description A conta não é nutricionista. */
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
    listFoodRestrictions: {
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
            /** @description Restrições (a lista pode ser vazia). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FoodRestriction"][];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo com o paciente. */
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
    createFoodRestriction: {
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
                "application/json": components["schemas"]["FoodRestrictionInput"];
            };
        };
        responses: {
            /** @description Restrição registrada; o endereço vem em Location. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FoodRestriction"];
                };
            };
            /** @description Campo fora das regras ou mais de 30 restrições; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo com o paciente. */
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
    updateFoodRestriction: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                clientId: string;
                restrictionId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FoodRestrictionInput"];
            };
        };
        responses: {
            /** @description Restrição editada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FoodRestriction"];
                };
            };
            /** @description Campo fora das regras; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo, ou a restrição não existe ou é de outro paciente. */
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
    removeFoodRestriction: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                clientId: string;
                restrictionId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Restrição apagada. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo, ou a restrição não existe ou é de outro paciente. */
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
    listClientMealLogs: {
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
            /** @description Por dia e pela ordem das refeições. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealLog"][];
                };
            };
            /** @description Período invertido ou maior que 45 dias; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo com o paciente. */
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
    listMealPlans: {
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
            /** @description Planos, do mais novo para o mais antigo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealPlan"][];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo com o paciente. */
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
    createMealPlan: {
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
                "application/json": components["schemas"]["MealPlanInput"];
            };
        };
        responses: {
            /** @description Plano criado; o endereço vem em Location. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealPlan"];
                };
            };
            /** @description Campo fora das regras ou alimento indisponível; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista; ou o profissional tem mais clientes ativos que o plano permite (DEV-0246, título "Limite do plano", com a conta no detail); ou, com evento antigo, a assinatura venceu (BR-14, título "Assinatura vencida"). Nos dois últimos, nada se cria, edita ou publica, e a leitura continua. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo com o paciente. */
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
    getClientNutritionProgress: {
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
            /** @description Aderência, alternativas e desvios. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DietProgress"];
                };
            };
            /** @description Período invertido ou maior que 26 semanas; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo com o paciente. */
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
    getClientDailyNutrition: {
        parameters: {
            query: {
                /** @description week: os últimos 7 dias; month: os últimos 30; 12w: 12 blocos de 7 dias, o último terminando hoje (São Paulo). No grátis, só week. */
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
            /** @description Um item por dia ou por bloco de 7 dias. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DailyNutrition"];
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
            /** @description A conta não é nutricionista (o personal também recebe 403), ou o cliente está no grátis e o período não é week (título "Limite do plano grátis"). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description Sem vínculo ativo com o paciente. */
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
    searchFoods: {
        parameters: {
            query?: {
                /** @description Trecho do nome. */
                name?: string;
                /** @description true para só os veganos; false para só os não veganos. */
                vegan?: string;
                /** @description Página, a partir de 0. */
                page?: string;
                /** @description Itens por página, de 1 a 50. */
                size?: string;
                /** @description name (padrão): pelo nome. relevance (DEV-0278): os próprios da nutricionista, depois os mais usados nos planos dela e então pelo nome. */
                sort?: "name" | "relevance";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Página da busca. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FoodPage"];
                };
            };
            /** @description Filtro fora das regras, página negativa ou tamanho fora de 1 a 50; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista. */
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
    createOwnFood: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FoodInput"];
            };
        };
        responses: {
            /** @description Alimento cadastrado; o endereço vem em Location. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Food"];
                };
            };
            /** @description Campo fora das regras ou ingrediente indisponível; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista. */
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
    viewFood: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                foodId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Alimento. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Food"];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O alimento não existe ou é próprio de outra nutricionista. */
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
    updateOwnFood: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                foodId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FoodInput"];
            };
        };
        responses: {
            /** @description Alimento editado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Food"];
                };
            };
            /** @description Campo fora das regras ou ingrediente indisponível; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O alimento não existe, é da TACO ou de outra nutricionista. */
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
    archiveOwnFood: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                foodId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Alimento arquivado (arquivar de novo não muda nada). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Food"];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O alimento não existe, é da TACO ou de outra nutricionista. */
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
    addFoodMeasure: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                foodId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FoodMeasureInput"];
            };
        };
        responses: {
            /** @description Medida cadastrada; o endereço vem em Location. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FoodMeasure"];
                };
            };
            /** @description Nome ou valor fora das regras, nome repetido ou mais de 10 medidas; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O alimento não existe ou é próprio de outra nutricionista. */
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
    removeFoodMeasure: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                foodId: string;
                measureId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Medida apagada. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A medida não existe, é de outro alimento ou de outra nutricionista. */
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
                    "application/json": components["schemas"]["NutritionExport"];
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
    listMyFoodRestrictions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Restrições (a lista pode ser vazia). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FoodRestriction"][];
                };
            };
            /** @description A conta não é de cliente. */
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
    logMyMeal: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                logId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MealLogInput"];
            };
        };
        responses: {
            /** @description Registro gravado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealLog"];
                };
            };
            /** @description Refeição, alimento ou alternativa inexistentes, ou troca na refeição não feita. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é de cliente, ou o registro é novo e o paciente está no plano grátis (reason FREE_PLAN_LIMIT, DEV-0309); a correção do registro de hoje continua. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O plano não existe, é de outro paciente ou ainda é rascunho. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O dia já passou, a refeição já foi registrada hoje, o id é de outro registro ou o plano foi substituído. */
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
    removeMyMealLog: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                logId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Registro apagado. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description A conta não é de cliente. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O registro não existe ou é de outro paciente. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O dia do registro já passou. */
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
    confirmMyMealPhoto: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                logId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MealPhotoConfirmation"];
            };
        };
        responses: {
            /** @description Registro com a URL de leitura da foto. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealLog"];
                };
            };
            /** @description Envio inexistente ou a foto não é JPEG/PNG de até 10 MB. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O registro não existe ou é de outro paciente. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O dia do registro já passou. */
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
    removeMyMealPhoto: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                logId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Registro sem a foto. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealLog"];
                };
            };
            /** @description O registro não existe ou é de outro paciente. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O dia do registro já passou. */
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
    requestMyMealPhotoUpload: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                logId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MealPhotoUploadRequest"];
            };
        };
        responses: {
            /** @description URL de envio e o id do envio. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealPhotoUpload"];
                };
            };
            /** @description O tipo não é JPEG nem PNG. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O registro não existe ou é de outro paciente. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O dia do registro já passou. */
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
    getMyMealPlanToday: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description O plano e os registros de hoje. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealPlanToday"];
                };
            };
            /** @description A conta não é de cliente. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O paciente não tem plano alimentar publicado. */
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
    listMyMealPlanVersions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                planId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Versões publicadas, da primeira para a última. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealPlanVersionSummary"][];
                };
            };
            /** @description A conta não é de cliente. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O plano não existe, é de outro paciente ou ainda é rascunho. */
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
    getMyMealPlanVersion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                planId: string;
                number: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A versão, com as refeições e os macros. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealPlan"];
                };
            };
            /** @description A conta não é de cliente. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O plano ou a versão não existe, é de outro paciente ou ainda é rascunho. */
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
    getMyNutritionProgress: {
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
            /** @description Aderência, alternativas e desvios. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DietProgress"];
                };
            };
            /** @description Período invertido ou maior que 26 semanas; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é de cliente, ou o período começa antes dos 90 dias do grátis. */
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
    getMyDailyNutrition: {
        parameters: {
            query: {
                /** @description week: os últimos 7 dias; month: os últimos 30; 12w: 12 blocos de 7 dias, o último terminando hoje (São Paulo). No grátis, só week. */
                period: "week" | "month" | "12w";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Um item por dia ou por bloco de 7 dias. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DailyNutrition"];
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
            /** @description A conta não é de cliente, ou o cliente está no grátis e o período não é week (título "Limite do plano grátis"). */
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
    getMealPlan: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                planId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Plano com as refeições e os macros. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealPlan"];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O plano não existe ou é de outra nutricionista. */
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
    updateMealPlan: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                planId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MealPlanInput"];
            };
        };
        responses: {
            /** @description Plano editado (no publicado, já na versão nova). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealPlan"];
                };
            };
            /** @description Campo fora das regras ou alimento indisponível; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista; ou o profissional tem mais clientes ativos que o plano permite (DEV-0246, título "Limite do plano", com a conta no detail); ou, com evento antigo, a assinatura venceu (BR-14, título "Assinatura vencida"). Nos dois últimos, nada se cria, edita ou publica, e a leitura continua. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O plano não existe, é de outra nutricionista ou o vínculo acabou. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O plano foi substituído, outra edição chegou antes ou ele mudou desde a leitura. */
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
    publishMealPlan: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                planId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Plano publicado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealPlan"];
                };
            };
            /** @description Alguma refeição sem alimento (BR-10); o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista; ou o profissional tem mais clientes ativos que o plano permite (DEV-0246, título "Limite do plano", com a conta no detail); ou, com evento antigo, a assinatura venceu (BR-14, título "Assinatura vencida"). Nos dois últimos, nada se cria, edita ou publica, e a leitura continua. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O plano não existe, é de outra nutricionista ou o vínculo acabou. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O plano já foi publicado. */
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
    listMealPlanVersions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                planId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Versões, da primeira para a última. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealPlanVersionSummary"][];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O plano não existe ou é de outra nutricionista. */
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
    getMealPlanVersion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                planId: string;
                number: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A versão, com as refeições e os macros. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MealPlan"];
                };
            };
            /** @description A conta não é nutricionista. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description O plano ou a versão não existe, ou o plano é de outra nutricionista. */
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
    listPatientNutritionActivity: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Um item por paciente vinculado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PatientActivity"][];
                };
            };
            /** @description A conta não é nutricionista. */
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
    listPatientDietAdherence: {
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
            /** @description Um item por paciente vinculado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PatientDietAdherence"][];
                };
            };
            /** @description Período invertido ou maior que 31 dias; o campo vem em errors. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            /** @description A conta não é nutricionista. */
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
}
