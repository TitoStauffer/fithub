package com.fithub.client.interfaces.rest;

/**
 * Os códigos estáveis dos bloqueios de regra do client-service (DEV-0346), na propriedade {@code reason} do Problem
 * Details e no {@code enum} do OpenAPI. Código publicado não muda de nome nem de sentido; o catálogo de todos os
 * serviços está no ENGENHARIA.md, seção 5.
 */
enum ProblemReason {
    /** 403: avaliação ou foto além do que o plano grátis permite (E17). */
    FREE_PLAN_LIMIT,
    /** 409: o termo aceito mudou depois que a tela o mostrou (aceite do convite, renovação ou dados de saúde). */
    TERMS_OUTDATED,
    /** 409: o perfil do cliente ainda não foi criado (ou, no Plus de cortesia do admin, a conta não tem o perfil). */
    PROFILE_REQUIRED,
    /** 409: o convite já foi aceito e não pode ser cancelado; encerra-se o vínculo. */
    INVITATION_ALREADY_ACCEPTED,
    /** 409: o cadastro do profissional ainda não chegou ao client-service. */
    PROFESSIONAL_NOT_READY,
    /** 409: o vínculo não pode mais ser renovado (vencido há mais de 30 dias ou encerrado). */
    LINK_RENEWAL_CLOSED,
    /** 409: a operação não vale num vínculo encerrado. */
    LINK_ENDED,
    /** 409: o cliente já tem vínculo ativo do mesmo tipo; a resposta traz {@code currentProfessionalName}. */
    CURRENT_LINK_EXISTS,
    /** 409: vínculo consigo mesmo, repetido com o mesmo profissional ou perdido na corrida de dois aceites. */
    LINK_NOT_ALLOWED,
    /** 410: o convite venceu, já foi usado ou foi cancelado. */
    INVITATION_EXPIRED,
    /** 409: encerrar o Plus de cortesia de uma conta que não tem cortesia valendo (DEV-0333). */
    PLUS_COURTESY_NOT_ACTIVE,
    /**
     * 404: há vínculo ativo, mas os dados de saúde ainda não foram informados (DEV-0360). É o único 404 com
     * {@code reason}: o outro 404 da mesma rota é o acesso que acabou.
     */
    HEALTH_PROFILE_NOT_INFORMED,
    /** 409: o admin reenvia um convite que já foi aceito, venceu ou foi cancelado (DEV-0364). */
    INVITATION_NOT_PENDING
}
