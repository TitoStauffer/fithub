package com.fithub.client.infrastructure.messaging;

import com.fithub.client.application.RecordPaidPlus;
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

/** Consome o {@code PlusDoClienteAlterado} do account-service (DEV-0302) para o direito do cliente (DEV-0305). */
@Configuration(proxyBeanMethods = false)
class ClientPlusChangedListener {

    static final String ROUTING_KEY = "account.client-plus-changed.v1";
    static final String QUEUE = "client.client-plus-changed";
    static final String DEAD_LETTER_QUEUE = QUEUE + ".dlq";

    private final RecordPaidPlus recordPaidPlus;
    private final ProcessedEvents processedEvents;
    private final JsonMapper jsonMapper;

    ClientPlusChangedListener(RecordPaidPlus recordPaidPlus, ProcessedEvents processedEvents, JsonMapper jsonMapper) {
        this.recordPaidPlus = recordPaidPlus;
        this.processedEvents = processedEvents;
        this.jsonMapper = jsonMapper;
    }

    /** Payload v1 ({@code libs/event-contracts}). */
    record Changed(UUID clientId, Instant paidUntil, Instant occurredAt) {}

    @Bean
    Queue clientPlusChangedQueue() {
        return QueueBuilder.durable(QUEUE)
                .deadLetterExchange("")
                .deadLetterRoutingKey(DEAD_LETTER_QUEUE)
                .build();
    }

    @Bean
    Queue clientPlusChangedDeadLetterQueue() {
        return QueueBuilder.durable(DEAD_LETTER_QUEUE).build();
    }

    @Bean
    Binding clientPlusChangedBinding(TopicExchange accountExchange) {
        return BindingBuilder.bind(clientPlusChangedQueue()).to(accountExchange).with(ROUTING_KEY);
    }

    @RabbitListener(queues = QUEUE)
    void onMessage(Message message) {
        Changed event = parse(message);
        processedEvents.processOnce(
                QUEUE, message, () -> recordPaidPlus.changed(event.clientId(), event.paidUntil(), event.occurredAt()));
    }

    /** Payload que não é do contrato vai direto para a fila de mensagens mortas: tentar de novo não resolve. */
    private Changed parse(Message message) {
        try {
            Changed event = jsonMapper.readValue(message.getBody(), Changed.class);
            if (event.clientId() == null || event.paidUntil() == null || event.occurredAt() == null) {
                throw new AmqpRejectAndDontRequeueException("PlusDoClienteAlterado sem campo obrigatório.");
            }
            return event;
        } catch (JacksonException invalid) {
            throw new AmqpRejectAndDontRequeueException("PlusDoClienteAlterado fora do contrato.", invalid);
        }
    }
}
