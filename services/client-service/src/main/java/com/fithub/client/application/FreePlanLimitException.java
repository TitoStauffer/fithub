package com.fithub.client.application;

/**
 * O que o cliente pediu fica fora do plano grátis (DEV-0235, PRD 9.2): medidas e % de gordura online e fotos novas.
 * Vira 403, com a mensagem para a pessoa.
 */
public class FreePlanLimitException extends RuntimeException {

    public FreePlanLimitException(String message) {
        super(message);
    }
}
