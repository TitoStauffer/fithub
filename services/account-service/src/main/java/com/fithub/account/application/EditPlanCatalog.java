package com.fithub.account.application;

import com.fithub.account.domain.admin.AdminAudit;
import com.fithub.account.domain.subscription.PlanCatalog;
import com.fithub.account.domain.subscription.PlanCatalogRepository;
import com.fithub.account.domain.subscription.Subscription;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.OptionalInt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * O admin lê e troca os números do catálogo dos planos (DEV-0331, FR-77), sem reiniciar o serviço. A troca passa pelas
 * regras do {@link PlanCatalog} e, numa transação só, grava o catálogo novo, a auditoria (o catálogo de antes e o novo)
 * e, se os limites mudaram, o {@code AssinaturaAlterada} de todos os profissionais no outbox, pelo
 * {@link RepublishPlanLimits}. Duas trocas ao mesmo tempo passam uma depois da outra, cada uma auditada com o valor que
 * de fato substituiu. Repetir o catálogo em vigor não muda nada, nem audita.
 *
 * <p>O preço novo vale para o checkout e a troca de plano feitos depois dele e, nas assinaturas vivas no Asaas, a partir
 * da próxima cobrança confirmada (DEV-0361, ver {@link PriceChange} e {@link SyncSubscriptionValue}).
 */
@Service
public class EditPlanCatalog {

    /** Quantas trocas o histórico mostra. */
    public static final int HISTORY = 20;

    /** A partir de quando o preço novo vale, para a tela avisar o admin. */
    public enum PriceChange {
        /**
         * Nos checkouts e nas trocas de plano feitos depois da troca e, na assinatura viva no Asaas, na próxima
         * cobrança: quando a próxima cobrança dela confirma, a assinatura passa ao preço novo, e a cobrança seguinte
         * vem nele (DEV-0361, decisão do Tito em 14/12/2026).
         */
        NEXT_CHARGE
    }

    /** Os números pedidos para um plano; limite nulo é sem limite. */
    public record Proposal(BigDecimal price, Integer maxActiveClients) {}

    /**
     * O catálogo e o histórico das trocas.
     *
     * @param catalog o catálogo em vigor
     * @param changes as últimas trocas, da mais nova para a mais antiga
     */
    public record View(PlanCatalog catalog, PriceChange priceChange, List<PlanCatalogRepository.Change> changes) {}

    private final PlanCatalogRepository catalogs;
    private final AdminAudit audit;
    private final RepublishPlanLimits republishPlanLimits;
    private final TransactionOperations transaction;
    private final Clock clock;

    public EditPlanCatalog(
            PlanCatalogRepository catalogs,
            AdminAudit audit,
            RepublishPlanLimits republishPlanLimits,
            TransactionOperations transaction,
            Clock clock) {
        this.catalogs = catalogs;
        this.audit = audit;
        this.republishPlanLimits = republishPlanLimits;
        this.transaction = transaction;
        this.clock = clock;
    }

    public View read() {
        return new View(catalogs.current(), PriceChange.NEXT_CHARGE, catalogs.changes(HISTORY));
    }

    /**
     * Troca o catálogo inteiro. Um catálogo incoerente é recusado com o {@link PlanCatalog.InvalidCatalogException},
     * antes de qualquer gravação.
     *
     * @param proposals os números de cada plano; os três planos são obrigatórios
     * @param adminId o {@code sub} do token do admin
     */
    public View change(Map<Subscription.Plan, Proposal> proposals, String adminId) {
        PlanCatalog next = catalog(proposals);
        transaction.executeWithoutResult(status -> {
            PlanCatalog previous = catalogs.lockCurrent();
            if (previous.describe().equals(next.describe())) {
                return;
            }
            Instant now = clock.instant();
            catalogs.replace(next);
            audit.record(
                    adminId, AdminAudit.Action.PLAN_CATALOG_CHANGED, null, previous.describe(), next.describe(), now);
            republishPlanLimits.republishIfChanged();
        });
        return read();
    }

    private static PlanCatalog catalog(Map<Subscription.Plan, Proposal> proposals) {
        Map<Subscription.Plan, PlanCatalog.Terms> terms = new EnumMap<>(Subscription.Plan.class);
        proposals.forEach((plan, proposal) -> {
            try {
                // Centavos sempre com duas casas: 49.9 e 49.90 são o mesmo preço, no banco e na auditoria.
                terms.put(
                        plan,
                        new PlanCatalog.Terms(
                                proposal.price().setScale(2, RoundingMode.UNNECESSARY),
                                proposal.maxActiveClients() == null
                                        ? OptionalInt.empty()
                                        : OptionalInt.of(proposal.maxActiveClients())));
            } catch (PlanCatalog.InvalidCatalogException invalid) {
                throw invalid.of(plan);
            }
        });
        return new PlanCatalog(terms);
    }
}
