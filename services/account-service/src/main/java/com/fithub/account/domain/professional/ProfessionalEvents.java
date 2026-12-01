package com.fithub.account.domain.professional;

import java.time.Instant;

/**
 * Eventos do profissional para os outros serviços (porta do domínio, ADR-003). Chamada dentro da
 * transação do cadastro: se o cadastro for desfeito, o evento também é.
 */
public interface ProfessionalEvents {

    /** O cadastro foi concluído agora (nunca chamado para um pedido repetido). */
    void registered(Professional professional);

    /** O admin conferiu ou recusou o registro (DEV-0231), para o client-service mostrar o selo (DEV-0268). */
    void registrationReviewed(Professional professional, Instant at);
}
