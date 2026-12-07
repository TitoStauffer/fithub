package com.fithub.training.infrastructure.messaging;

import com.fithub.commons.messaging.FithubMessagingProperties;
import com.fithub.commons.messaging.ProcessedEvents;
import com.fithub.training.application.PrescriptionAccess;
import com.fithub.training.application.RecordProfessional;
import com.fithub.training.domain.access.SubscriptionState;
import java.time.Instant;
import java.util.UUID;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Declarables;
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
 * Consumidor dos eventos do account-service: {@code AssinaturaAlterada} (DEV-0101) e {@code ProfissionalCadastrado}
 * (DEV-0212, o nome do profissional). Fila durável própria, consumo idempotente pela {@code java-commons} e fila de
 * mensagens mortas para payload fora do contrato. Nada do payload vai para log.
 */
@Configuration(proxyBeanMethods = false)
class AccountEventsListener {

    static final String EXCHANGE = "fithub.account";
    static final String SUBSCRIPTION_CHANGED = "account.subscription-changed.v1";
    static final String PROFESSIONAL_REGISTERED = "account.professional-registered.v1";
    static final String QUEUE = "training.account-events";
    static final String DEAD_LETTER_QUEUE = QUEUE + ".dlq";

    private final PrescriptionAccess prescriptionAccess;
    private final RecordProfessional recordProfessional;
    private final ProcessedEvents processedEvents;
    private final JsonMapper jsonMapper;

    AccountEventsListener(
            PrescriptionAccess prescriptionAccess,
            RecordProfessional recordProfessional,
            ProcessedEvents processedEvents,
            JsonMapper jsonMapper) {
        this.prescriptionAccess = prescriptionAccess;
        this.recordProfessional = recordProfessional;
        this.processedEvents = processedEvents;
        this.jsonMapper = jsonMapper;
    }

    /** AssinaturaAlterada v1, com o {@code validUntil} e os limites de clientes ativos (DEV-0230) opcionais. */
    record SubscriptionChanged(
            UUID professionalId,
            Boolean active,
            Instant occurredAt,
            Instant validUntil,
            Instant paidUntil,
            Integer maxActiveClients,
            Integer freeMaxActiveClients) {}

    /** ProfissionalCadastrado v1; o training só guarda o nome ({@code libs/event-contracts}). */
    record ProfessionalRegistered(UUID professionalId, String name, Instant occurredAt) {}

    @Bean
    Declarables accountEventsTopology(FithubMessagingProperties messaging) {
        TopicExchange exchange = messaging.sourceExchange(EXCHANGE);
        Queue queue = QueueBuilder.durable(QUEUE)
                .deadLetterExchange("")
                .deadLetterRoutingKey(DEAD_LETTER_QUEUE)
                .build();
        return new Declarables(
                exchange,
                queue,
                QueueBuilder.durable(DEAD_LETTER_QUEUE).build(),
                BindingBuilder.bind(queue).to(exchange).with(SUBSCRIPTION_CHANGED),
                BindingBuilder.bind(queue).to(exchange).with(PROFESSIONAL_REGISTERED));
    }

    @RabbitListener(queues = QUEUE)
    void onMessage(Message message) {
        Runnable handler = switch (message.getMessageProperties().getReceivedRoutingKey()) {
            case SUBSCRIPTION_CHANGED -> subscriptionChanged(message);
            case PROFESSIONAL_REGISTERED -> professionalRegistered(message);
            case null, default ->
                throw new AmqpRejectAndDontRequeueException("Routing key fora do que esta fila consome.");
        };
        processedEvents.processOnce(QUEUE, message, handler);
    }

    private Runnable subscriptionChanged(Message message) {
        SubscriptionChanged event = parse(message, SubscriptionChanged.class);
        if (event.professionalId() == null || event.active() == null || event.occurredAt() == null) {
            throw new AmqpRejectAndDontRequeueException("AssinaturaAlterada fora do contrato.");
        }
        return () -> prescriptionAccess.subscriptionChanged(
                event.professionalId(),
                new SubscriptionState(
                        event.active(),
                        event.validUntil(),
                        event.paidUntil(),
                        event.maxActiveClients(),
                        event.freeMaxActiveClients()),
                event.occurredAt());
    }

    private Runnable professionalRegistered(Message message) {
        ProfessionalRegistered event = parse(message, ProfessionalRegistered.class);
        if (event.professionalId() == null
                || event.name() == null
                || event.name().isBlank()
                || event.occurredAt() == null) {
            throw new AmqpRejectAndDontRequeueException("ProfissionalCadastrado fora do contrato.");
        }
        return () -> recordProfessional.registered(event.professionalId(), event.name(), event.occurredAt());
    }

    private <T> T parse(Message message, Class<T> type) {
        try {
            return jsonMapper.readValue(message.getBody(), type);
        } catch (JacksonException invalid) {
            throw new AmqpRejectAndDontRequeueException("Payload fora do contrato.");
        }
    }
}
