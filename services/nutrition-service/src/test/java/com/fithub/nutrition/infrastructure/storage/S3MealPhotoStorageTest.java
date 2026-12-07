package com.fithub.nutrition.infrastructure.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;

/**
 * O armazenamento contra um SeaweedFS de verdade, num bucket que nunca foi criado: é o estado do ambiente local e dos
 * testes antes do primeiro pedido de URL de envio (DEV-0295).
 */
class S3MealPhotoStorageTest {

    static final GenericContainer<?> SEAWEEDFS = new GenericContainer<>("chrislusf/seaweedfs:4.54")
            .withCommand("server -s3 -dir=/data -master.telemetry=false")
            .withEnv("AWS_ACCESS_KEY_ID", "fithub-test")
            .withEnv("AWS_SECRET_ACCESS_KEY", "fithub-test-secret")
            .withExposedPorts(8333)
            .waitingFor(Wait.forHttp("/healthz").forPort(8333));

    static S3MealPhotoStorage storage;

    @BeforeAll
    static void start() {
        SEAWEEDFS.start();
        String endpoint = "http://%s:%d".formatted(SEAWEEDFS.getHost(), SEAWEEDFS.getMappedPort(8333));
        storage = new S3MealPhotoStorage(
                endpoint, endpoint, "us-east-1", "fithub-test", "fithub-test-secret", "never-created");
    }

    @Test
    void deletingFromABucketThatDoesNotExistIsNotAnError() {
        // Era o 500 da confirmação com um envio que não existe: copy devolvia false e o delete lançava NoSuchBucket.
        assertThatCode(() -> storage.delete("meal-logs/any/upload")).doesNotThrowAnyException();
        assertThat(storage.copy("meal-logs/any/upload", "meal-logs/any/photo")).isFalse();
        assertThat(storage.describe("meal-logs/any/photo")).isEmpty();
    }
}
