package com.fithub.training.interfaces.rest;

/**
 * Os códigos estáveis dos bloqueios de regra do training-service (DEV-0345), na propriedade {@code reason} do Problem
 * Details e no {@code enum} do OpenAPI. Código publicado não muda de nome nem de sentido; o catálogo de todos os
 * serviços está no ENGENHARIA.md, seção 5.
 */
enum ProblemReason {
    /** 403: ficha própria, período da evolução ou recorde manual além do que o plano grátis permite (DEV-0234). */
    FREE_PLAN_LIMIT,
    /** 403: a assinatura do personal venceu; nada se cria nem se edita (BR-14). */
    SUBSCRIPTION_EXPIRED,
    /** 403: o personal tem mais clientes ativos que o plano permite (DEV-0246). */
    ACTIVE_CLIENT_LIMIT,
    /** 409: outra edição da ficha chegou antes (versão base desatualizada ou corrida no banco). */
    PLAN_EDIT_CONFLICT,
    /** 409: a operação não vale no estado atual da ficha (já publicada, substituída). */
    PLAN_STATE_CONFLICT,
    /** 403: a ficha própria fica só para consulta enquanto o aluno tem personal ativo. */
    OWN_PLAN_LOCKED,
    /** 409: o exercício próprio foi arquivado e não pode mais ser editado. */
    EXERCISE_ARCHIVED,
    /** 409: a série foi registrada ou corrigida depois do prazo do treino. */
    SESSION_CLOSED,
    /** 409: já há treino em andamento na ficha, ou o id do treino ou da série já é de outro registro. */
    SESSION_CONFLICT
}
