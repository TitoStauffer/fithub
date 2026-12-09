package com.fithub.health.infrastructure.messaging;

import com.fithub.commons.messaging.FithubMessagingProperties;
import com.fithub.commons.messaging.ProcessedEvents;
import com.fithub.health.application.EraseDeletedClient;
import com.fithub.health.application.ProjectClientEvents;
import com.fithub.health.domain.access.ClientEntitlement;
import com.fithub.health.domain.access.ProfessionalType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.Binding;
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
 * Consumidor dos eventos do client-service no health (DEV-0316, ADR-019, item 2): {@code VinculoAtivado},
 * {@code VinculoEncerrado} e {@code VinculoRenovado} (os dois tipos de profissional), {@code DireitoDoClienteAlterado}
 * (o Plus) e {@code ContaExcluida}, que apaga tudo do titular. Os eventos do mesmo cliente chegam na ordem do outbox
 * (publicador único): o {@code VinculoEncerrado} da exclusão vem antes do {@code ContaExcluida}. Fila durável própria,
 * consumo idempotente pela {@code java-commons} e fila de mensagens mortas para payload fora do contrato ou falha
 * depois das tentativas. Nada do payload vai para log.
 */
@Configuration(proxyBeanMethods = false)
class ClientEventsListener {

    static final String EXCHANGE = "fithub.client";
    static final String LINK_ACTIVATED = "client.link-activated.v1";
    static final String LINK_ENDED = "client.link-ended.v1";
    static final String LINK_RENEWED = "client.link-renewed.v1";
    static final String ACCOUNT_DELETED = "client.account-deleted.v1";
    static final String ENTITLEMENT_CHANGED = "client.entitlement-changed.v1";
    static final String QUEUE = "health.client-events";
    static final String DEAD_LETTER_QUEUE = QUEUE + ".dlq";

    private final ProjectClientEvents projectClientEvents;
    private final EraseDeletedClient eraseDeletedClient;
    private final ProcessedEvents processedEvents;
    private final JsonMapper jsonMapper;

    ClientEventsListener(
            ProjectClientEvents projectClientEvents,
            EraseDeletedClient eraseDeletedClient,
            ProcessedEvents processedEvents,
            JsonMapper jsonMapper) {
        this.projectClientEvents = projectClientEvents;
        this.eraseDeletedClient = eraseDeletedClient;
        this.processedEvents = processedEvents;
        this.jsonMapper = jsonMapper;
    }

    /** Campos dos eventos de vínculo (contratos v1); a data do acompanhamento é opcional no VinculoAtivado. */
    record LinkEvent(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            String professionalType,
            LocalDate followUpUntil,
            Instant occurredAt) {}

    /** O evento de vínculo conferido, com o tipo do profissional já do domínio. */
    record Link(LinkEvent event, ProfessionalType type) {}

    /** ContaExcluida v1. */
    record AccountDeleted(UUID clientId, Instant occurredAt) {}

    /** DireitoDoClienteAlterado v1; o {@code linked} é obrigatório no contrato, e o plano sai das datas. */
    record EntitlementChanged(
            UUID clientId, Boolean linked, LocalDate linkedUntil, Instant plusUntil, Instant occurredAt) {}

    @Bean
    Declarables healthClientEventsTopology(FithubMessagingProperties messaging) {
        TopicExchange exchange = messaging.sourceExchange(EXCHANGE);
        Queue queue = QueueBuilder.durable(QUEUE)
                .deadLetterExchange("")
                .deadLetterRoutingKey(DEAD_LETTER_QUEUE)
                .build();
        Binding activated = BindingBuilder.bind(queue).to(exchange).with(LINK_ACTIVATED);
        Binding ended = BindingBuilder.bind(queue).to(exchange).with(LINK_ENDED);
        Binding renewed = BindingBuilder.bind(queue).to(exchange).with(LINK_RENEWED);
        Binding deleted = BindingBuilder.bind(queue).to(exchange).with(ACCOUNT_DELETED);
        Binding entitlement = BindingBuilder.bind(queue).to(exchange).with(ENTITLEMENT_CHANGED);
        return new Declarables(
                exchange,
                queue,
                QueueBuilder.durable(DEAD_LETTER_QUEUE).build(),
                activated,
                ended,
                renewed,
                deleted,
                entitlement);
    }

    @RabbitListener(queues = QUEUE)
    void onMessage(Message message) {
        String routingKey = message.getMessageProperties().getReceivedRoutingKey();
        Runnable handler = switch (routingKey) {
            case LINK_ACTIVATED -> {
                Link link = parseLink(message);
                LinkEvent event = link.event();
                yield () -> projectClientEvents.linkActivated(
                        event.linkId(),
                        event.clientId(),
                        event.professionalId(),
                        link.type(),
                        event.occurredAt(),
                        event.followUpUntil());
            }
            case LINK_ENDED -> {
                Link link = parseLink(message);
                LinkEvent event = link.event();
                yield () -> projectClientEvents.linkEnded(
                        event.linkId(), event.clientId(), event.professionalId(), link.type(), event.occurredAt());
            }
            case LINK_RENEWED -> {
                Link link = parseLink(message);
                LinkEvent event = link.event();
                if (event.followUpUntil() == null) {
                    throw new AmqpRejectAndDontRequeueException("VinculoRenovado sem a data do acompanhamento.");
                }
                yield () -> projectClientEvents.linkRenewed(
                        event.linkId(),
                        event.clientId(),
                        event.professionalId(),
                        link.type(),
                        event.followUpUntil(),
                        event.occurredAt());
            }
            case ACCOUNT_DELETED -> {
                AccountDeleted event = parseDeleted(message);
                yield () -> eraseDeletedClient.accountDeleted(event.clientId(), event.occurredAt());
            }
            case ENTITLEMENT_CHANGED -> {
                EntitlementChanged event = parseEntitlement(message);
                yield () -> projectClientEvents.entitlementChanged(
                        event.clientId(),
                        new ClientEntitlement(event.linkedUntil(), event.plusUntil()),
                        event.occurredAt());
            }
            case null, default ->
                throw new AmqpRejectAndDontRequeueException("Routing key fora do que esta fila consome.");
        };
        processedEvents.processOnce(QUEUE, message, handler);
    }

    private Link parseLink(Message message) {
        LinkEvent event = read(message, LinkEvent.class);
        if (event.linkId() == null) {
            throw new AmqpRejectAndDontRequeueException("Evento de vínculo sem linkId.");
        }
        if (event.clientId() == null) {
            throw new AmqpRejectAndDontRequeueException("Evento de vínculo sem clientId.");
        }
        if (event.professionalId() == null) {
            throw new AmqpRejectAndDontRequeueException("Evento de vínculo sem professionalId.");
        }
        if (event.occurredAt() == null) {
            throw new AmqpRejectAndDontRequeueException("Evento de vínculo sem occurredAt.");
        }
        ProfessionalType type = ProfessionalType.fromContract(event.professionalType())
                .orElseThrow(() -> new AmqpRejectAndDontRequeueException("Tipo de profissional fora do contrato."));
        return new Link(event, type);
    }

    private AccountDeleted parseDeleted(Message message) {
        AccountDeleted event = read(message, AccountDeleted.class);
        if (event.clientId() == null || event.occurredAt() == null) {
            throw new AmqpRejectAndDontRequeueException("ContaExcluida fora do contrato.");
        }
        return event;
    }

    private EntitlementChanged parseEntitlement(Message message) {
        EntitlementChanged event = read(message, EntitlementChanged.class);
        if (event.clientId() == null || event.linked() == null || event.occurredAt() == null) {
            throw new AmqpRejectAndDontRequeueException("DireitoDoClienteAlterado fora do contrato.");
        }
        return event;
    }

    /** Payload que não é JSON do contrato vai para a fila de mensagens mortas; a mensagem não repete o payload. */
    private <T> T read(Message message, Class<T> type) {
        try {
            return jsonMapper.readValue(message.getBody(), type);
        } catch (JacksonException invalid) {
            throw new AmqpRejectAndDontRequeueException("Payload fora do contrato.");
        }
    }
}
