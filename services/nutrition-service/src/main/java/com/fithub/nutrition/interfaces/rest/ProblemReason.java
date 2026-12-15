package com.fithub.nutrition.interfaces.rest;

/**
 * Os códigos estáveis dos bloqueios de regra do nutrition-service (DEV-0341), na propriedade {@code reason} do Problem
 * Details e no {@code enum} do OpenAPI. Código publicado não muda de nome nem de sentido; o catálogo de todos os
 * serviços está no ENGENHARIA.md, seção 5.
 */
enum ProblemReason {
    /**
     * 403: período da evolução da dieta, da proteína ou da adesão além do que o plano grátis mostra, ou registro de
     * refeição novo no grátis (DEV-0309).
     */
    FREE_PLAN_LIMIT,
    /** 403: a assinatura do profissional venceu; nada se cria nem se edita (BR-14). */
    SUBSCRIPTION_EXPIRED,
    /** 403: o profissional tem mais clientes ativos que o plano permite (DEV-0246). */
    ACTIVE_CLIENT_LIMIT,
    /** 409: a operação não vale no estado atual do plano alimentar (já publicado, substituído). */
    MEAL_PLAN_STATE_CONFLICT,
    /** 409: outra edição ou publicação do plano alimentar chegou antes (versão base desatualizada). */
    MEAL_PLAN_EDIT_CONFLICT,
    /** 409: o registro de refeição não pode ser feito ou corrigido assim (refeição já registrada, outro dia). */
    MEAL_LOG_CONFLICT
}
