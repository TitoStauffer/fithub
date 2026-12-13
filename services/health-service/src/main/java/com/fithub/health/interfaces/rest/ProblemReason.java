package com.fithub.health.interfaces.rest;

/**
 * Os códigos estáveis dos bloqueios de regra do health-service (DEV-0341), na propriedade {@code reason} do Problem
 * Details e no {@code enum} do OpenAPI. Código publicado não muda de nome nem de sentido; o catálogo de todos os
 * serviços está no ENGENHARIA.md, seção 5.
 */
enum ProblemReason {
    /** 403: o mês ou as 12 semanas do resumo de saúde num cliente do plano grátis. */
    FREE_PLAN_LIMIT,
    /** 403: o cliente não liberou os dados de saúde para o profissional. */
    HEALTH_CONSENT_REQUIRED,
    /** 409: o termo dos dados de saúde mudou depois que a tela o mostrou. */
    TERMS_OUTDATED
}
