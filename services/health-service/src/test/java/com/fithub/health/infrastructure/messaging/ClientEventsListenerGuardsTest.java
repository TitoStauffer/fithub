package com.fithub.health.infrastructure.messaging;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import tools.jackson.databind.json.JsonMapper;

/**
 * Guardas de entrada do consumidor dos eventos do client-service no health (DEV-0316), sem banco nem broker. Cada caso
 * usa JSON válido que só a guarda recusa: sem ela, a mensagem chegaria ao consumo idempotente (aqui ausente) e falharia
 * com outra exceção, voltando à fila em vez de ir direto para a de mensagens mortas (aprendizado
 * guarda-de-entrada-de-mensagem-tem-teste).
 */
class ClientEventsListenerGuardsTest {

    private static final String LINK = UUID.randomUUID().toString();
    private static final String CLIENT = UUID.randomUUID().toString();
    private static final String PROFESSIONAL = UUID.randomUUID().toString();
    private static final String AT = "2026-12-09T12:00:00Z";

    private final ClientEventsListener listener =
            new ClientEventsListener(null, null, null, JsonMapper.builder().build());

    private static Message message(String routingKey, String payload) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(UUID.randomUUID().toString());
        properties.setReceivedRoutingKey(routingKey);
        return new Message(payload.getBytes(StandardCharsets.UTF_8), properties);
    }

    private void assertRejected(String routingKey, String... payloads) {
        for (String payload : payloads) {
            assertThatThrownBy(() -> listener.onMessage(message(routingKey, payload)))
                    .as(payload)
                    .isInstanceOf(AmqpRejectAndDontRequeueException.class);
        }
    }

    /** Evento de vínculo do contrato v1 sem um dos campos, ou com o tipo trocado. */
    private static String link(String linkId, String clientId, String professionalId, String type, String occurredAt) {
        StringBuilder json = new StringBuilder("{\"followUpUntil\": \"2027-03-01\"");
        append(json, "linkId", linkId);
        append(json, "clientId", clientId);
        append(json, "professionalId", professionalId);
        append(json, "professionalType", type);
        append(json, "occurredAt", occurredAt);
        return json.append('}').toString();
    }

    private static void append(StringBuilder json, String field, String value) {
        if (value != null) {
            json.append(", \"").append(field).append("\": \"").append(value).append('"');
        }
    }

    @Test
    void aLinkEventWithoutARequiredFieldIsRejectedWithoutRedelivery() {
        for (String routingKey : new String[] {
            ClientEventsListener.LINK_ACTIVATED, ClientEventsListener.LINK_ENDED, ClientEventsListener.LINK_RENEWED
        }) {
            assertRejected(
                    routingKey,
                    link(null, CLIENT, PROFESSIONAL, "nutritionist", AT),
                    link(LINK, null, PROFESSIONAL, "nutritionist", AT),
                    link(LINK, CLIENT, null, "personal_trainer", AT),
                    link(LINK, CLIENT, PROFESSIONAL, "personal_trainer", null),
                    "não é JSON");
        }
    }

    // O health projeta os dois tipos (ADR-019, item 2); um tipo fora do contrato não vira vínculo de tipo nenhum.
    @Test
    void aLinkEventWithAnUnknownOrMissingProfessionalTypeIsRejectedWithoutRedelivery() {
        for (String routingKey : new String[] {
            ClientEventsListener.LINK_ACTIVATED, ClientEventsListener.LINK_ENDED, ClientEventsListener.LINK_RENEWED
        }) {
            assertRejected(
                    routingKey,
                    link(LINK, CLIENT, PROFESSIONAL, "physiotherapist", AT),
                    link(LINK, CLIENT, PROFESSIONAL, "NUTRITIONIST", AT),
                    link(LINK, CLIENT, PROFESSIONAL, null, AT));
        }
    }

    // VinculoRenovado sem a data não tem o que guardar (DEV-0240): vai direto para a fila de mensagens mortas.
    @Test
    void aRenewedLinkWithoutTheFollowUpDateIsRejectedWithoutRedelivery() {
        String withoutDate = """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "personal_trainer",
                 "occurredAt": "2027-02-20T12:00:00Z"}
                """.formatted(LINK, CLIENT, PROFESSIONAL);
        assertRejected(ClientEventsListener.LINK_RENEWED, withoutDate);
    }

    @Test
    void anAccountDeletedEventWithoutARequiredFieldIsRejectedWithoutRedelivery() {
        assertRejected(
                ClientEventsListener.ACCOUNT_DELETED,
                "{\"occurredAt\": \"" + AT + "\"}",
                "{\"clientId\": \"" + CLIENT + "\"}",
                "não é JSON");
    }

    // DireitoDoClienteAlterado sem clientId, linked ou occurredAt está fora do contrato v1.
    @Test
    void anEntitlementWithoutARequiredFieldIsRejectedWithoutRedelivery() {
        assertRejected(
                ClientEventsListener.ENTITLEMENT_CHANGED,
                "{\"linked\": false, \"occurredAt\": \"" + AT + "\"}",
                "{\"clientId\": \"" + CLIENT + "\", \"occurredAt\": \"" + AT + "\"}",
                "{\"clientId\": \"" + CLIENT + "\", \"linked\": false}");
    }

    // O ClienteAtualizado e os eventos de fotos não são desta fila (ADR-019, item 2: sem cópia dos dados do cliente).
    @Test
    void aRoutingKeyOutsideTheQueueIsRejectedWithoutRedelivery() {
        assertRejected(
                "client.client-updated.v1",
                "{\"clientId\": \"" + CLIENT + "\", \"name\": \"Ana\", \"occurredAt\": \"" + AT + "\"}");
    }
}
