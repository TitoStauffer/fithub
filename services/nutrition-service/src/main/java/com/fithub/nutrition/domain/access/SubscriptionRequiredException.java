package com.fithub.nutrition.domain.access;

/**
 * O profissional não pode criar nem editar prescrições, e o que já entregou continua (BR-14): a assinatura venceu
 * (evento antigo, DEV-0101) ou ele tem mais clientes ativos que o plano permite (DEV-0246).
 */
public class SubscriptionRequiredException extends RuntimeException {

    private final String title;

    private SubscriptionRequiredException(String title, String message) {
        super(message);
        this.title = title;
    }

    public static SubscriptionRequiredException expired() {
        return new SubscriptionRequiredException(
                "Assinatura vencida", "Sua assinatura venceu. Renove para criar ou editar prescrições.");
    }

    public static SubscriptionRequiredException limitReached(int activeClients, int maxActiveClients) {
        String message = maxActiveClients == 0
                ? "O seu plano não permite clientes ativos. Assine um plano para criar ou editar prescrições."
                : "Você tem " + activeClients + (activeClients == 1 ? " cliente ativo" : " clientes ativos")
                        + ", e o seu plano permite até " + maxActiveClients
                        + ". Assine um plano maior para criar ou editar prescrições.";
        return new SubscriptionRequiredException("Limite do plano", message);
    }

    public String title() {
        return title;
    }
}
