package com.fithub.account.interfaces.rest;

/**
 * Os códigos estáveis dos bloqueios de regra do account-service (DEV-0347), na propriedade {@code reason} do Problem
 * Details e no {@code enum} do OpenAPI. Código publicado não muda de nome nem de sentido; o catálogo de todos os
 * serviços está no ENGENHARIA.md, seção 5.
 */
enum ProblemReason {
    /** 403: o admin que também é profissional não confere o próprio cadastro. */
    SELF_REVIEW,
    /** 409: a conta já tem cadastro de profissional com outros dados. */
    PROFESSIONAL_ALREADY_REGISTERED,
    /** 409: o checkout do plano pago com a assinatura do profissional ainda no período pago. */
    SUBSCRIPTION_ACTIVE,
    /** 409: já existe assinatura viva no Asaas para a conta (do profissional ou do Plus). */
    SUBSCRIPTION_IN_PROGRESS,
    /** 409: trocar o plano pago ou cancelar o Plus sem assinatura no Asaas. */
    SUBSCRIPTION_NOT_FOUND,
    /** 409: o checkout do Plus com o Plus pago ainda valendo. */
    PLUS_ACTIVE
}
