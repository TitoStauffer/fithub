package com.fithub.account.domain.subscription;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * Assinatura do profissional (DEV-0099, DEV-0230, FR-05, FR-06). O plano em vigor não é guardado: sai das datas na
 * hora da leitura, sem rotina agendada para virar o plano quando o período pago acaba.
 *
 * @param plan o plano pago, ou o Início para quem nunca pagou
 * @param paidUntil até quando o período pago vale; vazio enquanto nada foi pago
 */
public record Subscription(UUID professionalId, Plan plan, Instant paidUntil, Instant createdAt) {

    /** Os planos do profissional; os números de cada um ficam no {@link PlanCatalog}. */
    public enum Plan {
        /** Grátis, com poucos clientes ativos; é o plano de quem não tem período pago valendo. */
        START,
        PROFESSIONAL,
        UNLIMITED
    }

    /** O estado da assinatura num instante. */
    public enum Status {
        /** Período pago valendo: vale o plano pago. */
        ACTIVE,
        /** Sem período pago valendo: vale o Início. */
        FREE
    }

    public Subscription {
        Objects.requireNonNull(professionalId, "professionalId");
        Objects.requireNonNull(plan, "plan");
        Objects.requireNonNull(createdAt, "createdAt");
    }

    /** A assinatura de um profissional recém-cadastrado: no Início, sem prazo (o teste de 14 dias saiu). */
    public static Subscription start(UUID professionalId, Instant now) {
        return new Subscription(professionalId, Plan.START, null, now);
    }

    /** Pago no futuro é ativa; senão, vale o Início. */
    public Status status(Instant now) {
        return paidUntil != null && now.isBefore(paidUntil) ? Status.ACTIVE : Status.FREE;
    }

    /** O plano que vale em {@code now}: o pago enquanto o período pago vale, o Início depois. */
    public Plan planAt(Instant now) {
        return status(now) == Status.ACTIVE ? plan : Plan.START;
    }
}
