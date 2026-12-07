package com.fithub.client.domain.link;

import com.fithub.client.domain.professional.ProfessionalType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Vínculo entre cliente e profissional (DEV-0036 e DEV-0037, FR-10 a FR-13). O tipo é o do profissional; o
 * cliente tem no máximo um vínculo ativo de cada tipo (BR-07). Qualquer das partes encerra; o encerramento é
 * imediato e definitivo (BR-05).
 *
 * <p>O acompanhamento vai até uma data (DEV-0224, FR-63, FR-64). Passada a data, o vínculo fica vencido: continua gravado
 * como ativo, mas o profissional perde o acesso, e o estado sai da data na leitura ({@link #stateOn}). O profissional
 * renova o vencido por até {@link FollowUp#GRACE_DAYS} dias.
 *
 * @param clientId o {@code sub} da conta do cliente (ADR-009)
 * @param professionalId o {@code sub} da conta do profissional (ADR-009)
 * @param invitationId o convite aceito, ou {@code null} quando o cliente usou o código pessoal do profissional
 * @param endedAt quando foi encerrado, ou {@code null} se ativo
 * @param endedBy quem encerrou, ou {@code null} se ativo
 * @param followUpUntil o último dia de acesso do profissional, no calendário de {@link FollowUp#ZONE}
 * @param sharesTrainingHistory se o personal vê as sessões e os recordes de antes do vínculo (DEV-0228); sempre
 *     {@code false} no vínculo com nutricionista, que não vê treino (BR-03)
 */
public record Link(
        UUID id,
        UUID clientId,
        UUID professionalId,
        ProfessionalType type,
        Status status,
        UUID invitationId,
        Instant startedAt,
        Instant endedAt,
        Party endedBy,
        LocalDate followUpUntil,
        boolean sharesTrainingHistory) {

    /** O que está gravado. Vencido não é gravado: sai da data ({@link #stateOn}). */
    public enum Status {
        ACTIVE,
        ENDED
    }

    /** Como o vínculo está num dia, para quem o vê. */
    public enum State {
        ACTIVE,
        EXPIRED,
        ENDED
    }

    /** As partes do vínculo. */
    public enum Party {
        CLIENT,
        PROFESSIONAL,
        /** O próprio sistema, quando o vínculo venceu e não foi renovado no prazo (DEV-0241). */
        SYSTEM
    }

    public Link {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(clientId, "clientId");
        Objects.requireNonNull(professionalId, "professionalId");
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(status, "status");
        Objects.requireNonNull(startedAt, "startedAt");
        Objects.requireNonNull(followUpUntil, "followUpUntil");
        if (clientId.equals(professionalId)) {
            throw new LinkRuleException("Você não pode se vincular a si mesmo.");
        }
        if ((status == Status.ENDED) != (endedAt != null && endedBy != null)) {
            throw new IllegalArgumentException("Vínculo encerrado precisa de data e de quem encerrou.");
        }
        if (sharesTrainingHistory && type != ProfessionalType.PERSONAL_TRAINER) {
            throw new IllegalArgumentException("Só o vínculo com personal compartilha o histórico de treinos.");
        }
    }

    /**
     * Vínculo novo, ativo a partir de agora, com o acompanhamento durando estes meses a partir de hoje e a escolha do
     * cliente sobre o histórico de treinos.
     */
    public static Link start(
            UUID id,
            UUID clientId,
            UUID professionalId,
            ProfessionalType type,
            UUID invitationId,
            Instant now,
            int followUpMonths,
            boolean sharesTrainingHistory) {
        LocalDate until = FollowUp.until(FollowUp.today(now), followUpMonths);
        return new Link(
                id,
                clientId,
                professionalId,
                type,
                Status.ACTIVE,
                invitationId,
                now,
                null,
                null,
                until,
                sharesTrainingHistory);
    }

    /** O estado no dia: encerrado, ativo até a data do acompanhamento (inclusive) ou vencido depois dela. */
    public State stateOn(LocalDate today) {
        if (status == Status.ENDED) {
            return State.ENDED;
        }
        return today.isAfter(followUpUntil) ? State.EXPIRED : State.ACTIVE;
    }

    /** Se o profissional ainda muda a data: vínculo ativo, ou vencido há no máximo {@link FollowUp#GRACE_DAYS} dias. */
    public boolean renewableOn(LocalDate today) {
        return status == Status.ACTIVE && !today.isAfter(FollowUp.lastRenewalDay(followUpUntil));
    }

    /**
     * O profissional muda a data do acompanhamento (FR-63). A data nova fica entre hoje e 12 meses à frente. Vínculo
     * encerrado ou vencido há mais de {@link FollowUp#GRACE_DAYS} dias não se renova: só um convite novo.
     */
    public Link renew(LocalDate until, LocalDate today) {
        Objects.requireNonNull(until, "until");
        if (!renewableOn(today)) {
            throw new RenewalClosedException();
        }
        if (until.isBefore(today) || until.isAfter(FollowUp.maxUntil(today))) {
            throw new InvalidFollowUpException();
        }
        return new Link(
                id,
                clientId,
                professionalId,
                type,
                status,
                invitationId,
                startedAt,
                endedAt,
                endedBy,
                until,
                sharesTrainingHistory);
    }

    /** O prazo para renovar acabou, ou o vínculo foi encerrado. */
    public static final class RenewalClosedException extends RuntimeException {

        public RenewalClosedException() {
            super("Este vínculo não pode mais ser renovado. Encerre o vínculo e envie um novo convite ao cliente.");
        }
    }

    /** A data pedida está no passado ou a mais de 12 meses. */
    public static final class InvalidFollowUpException extends RuntimeException {

        public InvalidFollowUpException() {
            super("Informe uma data de hoje até 12 meses à frente.");
        }
    }

    /** A parte que esta conta é no vínculo, ou vazio se ela não for parte. */
    public Optional<Party> partyOf(UUID account) {
        if (clientId.equals(account)) {
            return Optional.of(Party.CLIENT);
        }
        if (professionalId.equals(account)) {
            return Optional.of(Party.PROFESSIONAL);
        }
        return Optional.empty();
    }

    /** Encerramento pela parte dada. Encerrar de novo não muda nada: vale o primeiro encerramento. */
    public Link end(Party by, Instant now) {
        if (status == Status.ENDED) {
            return this;
        }
        return new Link(
                id,
                clientId,
                professionalId,
                type,
                Status.ENDED,
                invitationId,
                startedAt,
                now,
                by,
                followUpUntil,
                sharesTrainingHistory);
    }
}
