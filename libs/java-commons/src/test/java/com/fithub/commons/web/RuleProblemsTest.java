package com.fithub.commons.web;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

/** O bloqueio de regra (DEV-0341): o {@code reason} na resposta e no log, sem o {@code detail}. */
@ExtendWith(OutputCaptureExtension.class)
class RuleProblemsTest {

    private static final String DETAIL = "Você tem 7 clientes ativos, MARCADOR-0341.";

    private enum Reason {
        FREE_PLAN_LIMIT
    }

    @Test
    void theProblemKeepsTheCurrentFieldsAndAddsTheReason() {
        ProblemDetail problem =
                RuleProblems.of(HttpStatus.FORBIDDEN, Reason.FREE_PLAN_LIMIT, "Limite do plano grátis", DETAIL);

        assertThat(problem.getStatus()).isEqualTo(403);
        assertThat(problem.getTitle()).isEqualTo("Limite do plano grátis");
        assertThat(problem.getDetail()).isEqualTo(DETAIL);
        assertThat(problem.getProperties()).containsEntry(RuleProblems.REASON, "FREE_PLAN_LIMIT");
    }

    @Test
    void theBlockGoesToTheLogWithTheReasonButNotTheDetail(CapturedOutput output) {
        RuleProblems.of(HttpStatus.CONFLICT, Reason.FREE_PLAN_LIMIT, "Limite do plano grátis", DETAIL);

        assertThat(output)
                .contains("Bloqueio de regra de negócio: status=409, reason=FREE_PLAN_LIMIT")
                .doesNotContain("MARCADOR-0341");
    }
}
