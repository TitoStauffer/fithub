package com.fithub.nutrition.domain.access;

/**
 * O profissional não pode criar nem editar prescrições, e o que já entregou continua (BR-14): a assinatura venceu
 * (evento antigo, DEV-0101) ou ele tem mais clientes ativos que o plano permite (DEV-0246).
 */
public class SubscriptionRequiredException extends RuntimeException {

    private final String title;
    private final boolean limitReached;

    private SubscriptionRequiredException(String title, String message, boolean limitReached) {
        super(message);
        this.title = title;
        this.limitReached = limitReached;
    }

    public static SubscriptionRequiredException expired() {
        return new SubscriptionRequiredException(
                "Assinatura vencida", "Sua assinatura venceu. Renove para criar ou editar prescrições.", false);
    }

    /**
     * Os ativos são os vínculos deste serviço, e o texto diz "pacientes": o nutrition só atende a nutricionista
     * (DEV-0365, PRD "Termo por profissão").
     */
    public static SubscriptionRequiredException limitReached(int activeClients, int maxActiveClients) {
        String message = maxActiveClients == 0
                ? "O seu plano não permite pacientes ativos. Assine um plano para criar ou editar prescrições."
                : "Você tem " + activeClients + (activeClients == 1 ? " paciente ativo" : " pacientes ativos")
                        + ", e o seu plano permite até " + maxActiveClients
                        + ". Assine um plano maior para criar ou editar prescrições.";
        return new SubscriptionRequiredException("Limite do plano", message, true);
    }

    public String title() {
        return title;
    }

    /** O bloqueio é do limite de clientes ativos do plano, e não da assinatura vencida (DEV-0341). */
    public boolean limitReached() {
        return limitReached;
    }
}
