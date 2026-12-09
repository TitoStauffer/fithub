package com.fithub.client.infrastructure.messaging;

import com.fithub.client.domain.assessment.InactivePhotos;
import com.fithub.commons.messaging.FithubMessagingProperties;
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
 * Consome o {@code FotosDoPratoAlteradas} do nutrition (DEV-0312) e projeta se o cliente tem foto do prato (DEV-0310),
 * para o aviso e a exclusão das fotos por inatividade no grátis valerem também para quem só tem foto do prato.
 */
@Configuration(proxyBeanMethods = false)
class MealPhotosChangedListener {

    static final String EXCHANGE = "fithub.nutrition";
    static final String ROUTING_KEY = "nutrition.meal-photos-changed.v1";
    static final String QUEUE = "client.meal-photos-changed";
    static final String DEAD_LETTER_QUEUE = QUEUE + ".dlq";

    private final InactivePhotos inactivePhotos;
    private final ProcessedEvents processedEvents;
    private final JsonMapper jsonMapper;

    MealPhotosChangedListener(InactivePhotos inactivePhotos, ProcessedEvents processedEvents, JsonMapper jsonMapper) {
        this.inactivePhotos = inactivePhotos;
        this.processedEvents = processedEvents;
        this.jsonMapper = jsonMapper;
    }

    /** Payload v1 ({@code libs/event-contracts}). */
    record Changed(UUID clientId, Boolean hasPhotos, Instant occurredAt) {}

    @Bean
    TopicExchange nutritionExchange(FithubMessagingProperties messaging) {
        // Mesmas propriedades da declaração do nutrition-service; em produção, só o administrador do broker a declara.
        return messaging.sourceExchange(EXCHANGE);
    }

    @Bean
    Queue mealPhotosChangedQueue() {
        return QueueBuilder.durable(QUEUE)
                .deadLetterExchange("")
                .deadLetterRoutingKey(DEAD_LETTER_QUEUE)
                .build();
    }

    @Bean
    Queue mealPhotosChangedDeadLetterQueue() {
        return QueueBuilder.durable(DEAD_LETTER_QUEUE).build();
    }

    @Bean
    Binding mealPhotosChangedBinding(TopicExchange nutritionExchange) {
        return BindingBuilder.bind(mealPhotosChangedQueue())
                .to(nutritionExchange)
                .with(ROUTING_KEY);
    }

    @RabbitListener(queues = QUEUE)
    void onMessage(Message message) {
        Changed event = parse(message);
        processedEvents.processOnce(
                QUEUE,
                message,
                () -> inactivePhotos.recordMealPhotos(event.clientId(), event.hasPhotos(), event.occurredAt()));
    }

    /** Payload que não é do contrato vai direto para a fila de mensagens mortas: tentar de novo não resolve. */
    private Changed parse(Message message) {
        try {
            Changed event = jsonMapper.readValue(message.getBody(), Changed.class);
            if (event.clientId() == null || event.hasPhotos() == null || event.occurredAt() == null) {
                throw new AmqpRejectAndDontRequeueException("FotosDoPratoAlteradas sem campo obrigatório.");
            }
            return event;
        } catch (JacksonException invalid) {
            throw new AmqpRejectAndDontRequeueException("FotosDoPratoAlteradas fora do contrato.", invalid);
        }
    }
}
