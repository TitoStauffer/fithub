package com.fithub.client.infrastructure.messaging;

import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.professional.RegistrationSituation;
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
 * Consumidor do {@code RegistroConferido} (DEV-0268, FR-60): guarda a conferência do registro do profissional para o
 * selo "registro conferido" que o cliente vê. Fila durável própria ligada à exchange do account-service, consumo
 * idempotente pela {@code java-commons} (reentrega não repete) e fila de mensagens mortas para o que falhar depois das
 * tentativas. Eventos fora de ordem também se resolvem: vale a conferência mais nova.
 */
@Configuration(proxyBeanMethods = false)
class ProfessionalRegistrationReviewedListener {

    static final String ROUTING_KEY = "account.professional-registration-reviewed.v1";
    static final String QUEUE = "client.professional-registration-reviewed";
    static final String DEAD_LETTER_QUEUE = QUEUE + ".dlq";

    private final RecordProfessional recordProfessional;
    private final ProcessedEvents processedEvents;
    private final JsonMapper jsonMapper;

    ProfessionalRegistrationReviewedListener(
            RecordProfessional recordProfessional, ProcessedEvents processedEvents, JsonMapper jsonMapper) {
        this.recordProfessional = recordProfessional;
        this.processedEvents = processedEvents;
        this.jsonMapper = jsonMapper;
    }

    /** Payload v1 ({@code libs/event-contracts}); não leva o número do registro. */
    record Reviewed(UUID professionalId, String situation, Instant occurredAt) {}

    @Bean
    Queue professionalRegistrationReviewedQueue() {
        return QueueBuilder.durable(QUEUE)
                .deadLetterExchange("")
                .deadLetterRoutingKey(DEAD_LETTER_QUEUE)
                .build();
    }

    @Bean
    Queue professionalRegistrationReviewedDeadLetterQueue() {
        return QueueBuilder.durable(DEAD_LETTER_QUEUE).build();
    }

    @Bean
    Binding professionalRegistrationReviewedBinding(TopicExchange accountExchange) {
        return BindingBuilder.bind(professionalRegistrationReviewedQueue())
                .to(accountExchange)
                .with(ROUTING_KEY);
    }

    @RabbitListener(queues = QUEUE)
    void onMessage(Message message) {
        Reviewed event = parse(message);
        processedEvents.processOnce(
                QUEUE,
                message,
                () -> recordProfessional.registrationReviewed(
                        event.professionalId(),
                        RegistrationSituation.fromContract(event.situation()),
                        event.occurredAt()));
    }

    /** Payload que não é do contrato vai direto para a fila de mensagens mortas: tentar de novo não resolve. */
    private Reviewed parse(Message message) {
        try {
            Reviewed event = jsonMapper.readValue(message.getBody(), Reviewed.class);
            if (event.professionalId() == null || event.occurredAt() == null) {
                throw new AmqpRejectAndDontRequeueException("RegistroConferido sem campo obrigatório.");
            }
            RegistrationSituation.fromContract(event.situation());
            return event;
        } catch (JacksonException | IllegalArgumentException invalid) {
            throw new AmqpRejectAndDontRequeueException("RegistroConferido fora do contrato.", invalid);
        }
    }
}
