package com.fithub.nutrition.infrastructure.messaging;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import tools.jackson.databind.json.JsonMapper;

/**
 * Guardas de entrada do {@code ContaExcluida}, do {@code VinculoRenovado}, do {@code DireitoDoClienteAlterado} e do
 * {@code FotosApagadasPorInatividade} no consumidor dos eventos do client-service (DEV-0163, DEV-0240, DEV-0292,
 * DEV-0299), sem banco nem broker. Cada caso usa JSON
 * válido que só a guarda recusa: sem ela, a mensagem chegaria ao consumo idempotente (aqui ausente) e falharia com
 * outra exceção, voltando à fila em vez de ir direto para a de mensagens mortas.
 */
class ClientEventsListenerGuardsTest {

    private final ClientEventsListener listener = new ClientEventsListener(
            null, null, null, null, JsonMapper.builder().build());

    private static Message message(String payload) {
        return message(ClientEventsListener.ACCOUNT_DELETED, payload);
    }

    private static Message message(String routingKey, String payload) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(UUID.randomUUID().toString());
        properties.setReceivedRoutingKey(routingKey);
        return new Message(payload.getBytes(StandardCharsets.UTF_8), properties);
    }

    private void assertRejected(String payload) {
        assertThatThrownBy(() -> listener.onMessage(message(payload)))
                .isInstanceOf(AmqpRejectAndDontRequeueException.class);
    }

    @Test
    void anAccountDeletedEventWithoutRequiredFieldIsRejectedWithoutRedelivery() {
        assertRejected("{\"occurredAt\": \"2026-11-25T12:00:00Z\"}");
        assertRejected("{\"clientId\": \"" + UUID.randomUUID() + "\"}");
        assertRejected("não é JSON");
    }

    // DireitoDoClienteAlterado sem clientId, linked ou occurredAt está fora do contrato v1 (DEV-0292).
    @Test
    void entitlementWithoutARequiredFieldIsRejectedWithoutRedelivery() {
        String client = UUID.randomUUID().toString();
        for (String payload : new String[] {
            "{\"linked\": false, \"occurredAt\": \"2026-12-01T12:00:00Z\"}",
            "{\"clientId\": \"" + client + "\", \"occurredAt\": \"2026-12-01T12:00:00Z\"}",
            "{\"clientId\": \"" + client + "\", \"linked\": false}"
        }) {
            assertThatThrownBy(() -> listener.onMessage(message(ClientEventsListener.ENTITLEMENT_CHANGED, payload)))
                    .as(payload)
                    .isInstanceOf(AmqpRejectAndDontRequeueException.class);
        }
    }

    // FotosApagadasPorInatividade sem clientId ou occurredAt está fora do contrato v1 (DEV-0299).
    @Test
    void inactivePhotosErasedWithoutARequiredFieldIsRejectedWithoutRedelivery() {
        for (String payload : new String[] {
            "{\"occurredAt\": \"2026-12-08T12:00:00Z\"}", "{\"clientId\": \"" + UUID.randomUUID() + "\"}"
        }) {
            assertThatThrownBy(() -> listener.onMessage(message(ClientEventsListener.INACTIVE_PHOTOS_ERASED, payload)))
                    .as(payload)
                    .isInstanceOf(AmqpRejectAndDontRequeueException.class);
        }
    }

    // VinculoRenovado sem a data não tem o que guardar (DEV-0240): vai direto para a fila de mensagens mortas.
    @Test
    void renewedLinkWithoutTheFollowUpDateIsRejectedWithoutRedelivery() {
        String withoutDate = """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "personal_trainer",
                 "occurredAt": "2027-02-20T12:00:00Z"}
                """.formatted(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID());
        assertThatThrownBy(() -> listener.onMessage(message(ClientEventsListener.LINK_RENEWED, withoutDate)))
                .isInstanceOf(AmqpRejectAndDontRequeueException.class);
    }
}
