package com.fithub.client.infrastructure.messaging;

import com.fithub.client.application.RecordProfessional;
import com.fithub.commons.messaging.ProcessedEvents;
import java.time.Instant;
import java.util.UUID;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * Consumidor do {@code AssinaturaAlterada} do account-service (DEV-0359): guarda só o fim do período pago do
 * profissional, para a lista do admin filtrar pelo plano pago (DEV-0354, ADR-021). Fila durável própria ligada à
 * exchange do account-service, consumo idempotente pela {@code java-commons} e fila de mensagens mortas para payload
 * fora do contrato. Evento fora de ordem não volta o plano: vale o mais novo. Nada do payload vai para log.
 */
@Configuration(proxyBeanMethods = false)
class ProfessionalSubscriptionChangedListener {

    static final String ROUTING_KEY = "account.subscription-changed.v1";
    static final String QUEUE = "client.professional-subscription-changed";
    static final String DEAD_LETTER_QUEUE = QUEUE + ".dlq";

    private final RecordProfessional recordProfessional;
    private final ProcessedEvents processedEvents;
    private final JsonMapper jsonMapper;

    ProfessionalSubscriptionChangedListener(
            RecordProfessional recordProfessional, ProcessedEvents processedEvents, JsonMapper jsonMapper) {
        this.recordProfessional = recordProfessional;
        this.processedEvents = processedEvents;
        this.jsonMapper = jsonMapper;
    }

    /**
     * O que o client-service lê do payload v1 ({@code libs/event-contracts}); os outros campos (o {@code active} e os
     * limites) são do training e do nutrition. {@code paidUntil} ausente: sem período pago.
     */
    record Changed(UUID professionalId, Instant paidUntil, Instant occurredAt) {}

    @Bean
    Queue professionalSubscriptionChangedQueue() {
        return QueueBuilder.durable(QUEUE)
                .deadLetterExchange("")
                .deadLetterRoutingKey(DEAD_LETTER_QUEUE)
                .build();
    }

    @Bean
    Queue professionalSubscriptionChangedDeadLetterQueue() {
        return QueueBuilder.durable(DEAD_LETTER_QUEUE).build();
    }

    @Bean
    Binding professionalSubscriptionChangedBinding(TopicExchange accountExchange) {
        return BindingBuilder.bind(professionalSubscriptionChangedQueue())
                .to(accountExchange)
                .with(ROUTING_KEY);
    }

    @RabbitListener(queues = QUEUE)
    void onMessage(Message message) {
        Changed event = parse(message);
        processedEvents.processOnce(
                QUEUE,
                message,
                () -> recordProfessional.subscriptionChanged(
                        event.professionalId(), event.paidUntil(), event.occurredAt()));
    }

    /** Payload que não é do contrato vai direto para a fila de mensagens mortas: tentar de novo não resolve. */
    private Changed parse(Message message) {
        try {
            Changed event = jsonMapper.readValue(message.getBody(), Changed.class);
            if (event.professionalId() == null || event.occurredAt() == null) {
                throw new AmqpRejectAndDontRequeueException("AssinaturaAlterada sem campo obrigatório.");
            }
            return event;
        } catch (JacksonException invalid) {
            throw new AmqpRejectAndDontRequeueException("AssinaturaAlterada fora do contrato.", invalid);
        }
    }
}
