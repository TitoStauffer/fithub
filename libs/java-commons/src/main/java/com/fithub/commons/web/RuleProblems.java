package com.fithub.commons.web;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

/**
 * Problem Details de bloqueio de regra de negócio (DEV-0341): além de {@code title} e {@code detail}, a resposta traz
 * a propriedade {@code reason}, um código estável em inglês e MAIÚSCULAS para a web e o app decidirem sem depender do
 * texto. O {@code title} continua só como texto para a pessoa.
 *
 * <p>Cada serviço declara os seus códigos num enum próprio (que também vira o {@code enum} do OpenAPI) e passa a
 * constante aqui. O bloqueio vai para o log com o status e o código, nunca com o {@code detail}, que pode citar números
 * do cliente. O catálogo dos códigos está no ENGENHARIA.md, seção 5.
 */
public final class RuleProblems {

    /** Nome da propriedade do Problem Details com o código do bloqueio. */
    public static final String REASON = "reason";

    private static final Logger log = LoggerFactory.getLogger(RuleProblems.class);

    private RuleProblems() {}

    /** O Problem Details do bloqueio, com o {@code reason}, já registrado no log. */
    public static ProblemDetail of(HttpStatus status, Enum<?> reason, String title, String detail) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title);
        problem.setProperty(REASON, reason.name());
        log.info("Bloqueio de regra de negócio: status={}, reason={}", status.value(), reason.name());
        return problem;
    }
}
