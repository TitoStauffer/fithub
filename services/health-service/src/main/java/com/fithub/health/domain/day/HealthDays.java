package com.fithub.health.domain.day;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Os totais diários de saúde de cada cliente (porta do domínio, DEV-0318, ADR-019, itens 3, 4 e 9). */
public interface HealthDays {

    /**
     * Grava o lote do cliente: cada métrica presente em cada dia substitui a que estava, e a métrica ausente fica como
     * estava. Reenviar o mesmo lote não duplica nada.
     */
    void save(UUID clientId, List<HealthDay> days, Instant syncedAt);

    /** Todos os dias guardados do cliente, do mais antigo para o mais novo, para a exportação. */
    List<HealthDay> allOf(UUID clientId);

    /** Os dias guardados do cliente de {@code from} a {@code to}, inclusive, do mais antigo para o mais novo. */
    List<HealthDay> between(UUID clientId, LocalDate from, LocalDate to);

    /** O último envio do app, de qualquer dia guardado; vazio se o cliente nunca sincronizou. */
    Optional<Instant> lastSyncedAt(UUID clientId);

    /** Apaga os totais de dias anteriores ao corte, de todos os clientes; devolve quantas linhas saíram. */
    int purgeBefore(LocalDate cutoff);
}
