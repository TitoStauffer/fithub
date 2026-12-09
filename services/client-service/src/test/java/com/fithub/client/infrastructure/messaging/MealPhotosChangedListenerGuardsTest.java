package com.fithub.client.infrastructure.messaging;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import tools.jackson.databind.json.JsonMapper;

/**
 * Guardas de entrada do consumidor do {@code FotosDoPratoAlteradas} (DEV-0310), sem banco nem broker. Cada caso usa
 * JSON válido que só a guarda recusa: sem ela, a mensagem chegaria ao consumo idempotente (aqui ausente) e falharia com
 * outra exceção, indo para as retentativas em vez de direto para a fila de mensagens mortas (aprendizado
 * guarda-de-entrada-de-mensagem-tem-teste).
 */
class MealPhotosChangedListenerGuardsTest {

    private static final String CLIENT = UUID.randomUUID().toString();

    private final MealPhotosChangedListener listener =
            new MealPhotosChangedListener(null, null, JsonMapper.builder().build());

    private void assertRejected(String payload) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(UUID.randomUUID().toString());
        Message message = new Message(payload.getBytes(StandardCharsets.UTF_8), properties);
        assertThatThrownBy(() -> listener.onMessage(message)).isInstanceOf(AmqpRejectAndDontRequeueException.class);
    }

    @Test
    void missingClientIsRejectedWithoutRetry() {
        assertRejected("{\"hasPhotos\": true, \"occurredAt\": \"2026-12-08T10:00:00Z\"}");
    }

    @Test
    void missingHasPhotosIsRejectedWithoutRetry() {
        assertRejected("{\"clientId\": \"" + CLIENT + "\", \"occurredAt\": \"2026-12-08T10:00:00Z\"}");
    }

    @Test
    void missingOccurredAtIsRejectedWithoutRetry() {
        assertRejected("{\"clientId\": \"" + CLIENT + "\", \"hasPhotos\": true}");
    }

    @Test
    void payloadOutsideTheContractIsRejectedWithoutRetry() {
        assertRejected("{\"clientId\": \"" + CLIENT + "\", \"hasPhotos\": \"talvez\", "
                + "\"occurredAt\": \"2026-12-08T10:00:00Z\"}");
        assertRejected("não é JSON");
    }
}
