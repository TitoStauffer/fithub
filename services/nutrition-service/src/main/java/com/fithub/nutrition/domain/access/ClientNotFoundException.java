package com.fithub.nutrition.domain.access;

/**
 * O profissional não tem vínculo ativo com o cliente (BR-02). Vira 404, como se o cliente não existisse: a
 * resposta não revela quem usa o FitHub. O texto diz "paciente": o nutrition só atende a nutricionista (DEV-0365, PRD
 * "Termo por profissão").
 */
public final class ClientNotFoundException extends RuntimeException {

    public ClientNotFoundException() {
        super("Paciente não encontrado.");
    }
}
