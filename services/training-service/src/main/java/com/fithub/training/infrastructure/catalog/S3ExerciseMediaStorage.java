package com.fithub.training.infrastructure.catalog;

import com.fithub.training.application.ExerciseMediaStorage;
import java.net.URI;
import java.nio.file.Path;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.CreateBucketRequest;
import software.amazon.awssdk.services.s3.model.HeadBucketRequest;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;

/**
 * GIFs dos exercícios no bucket {@code fithub-exercise-media} do SeaweedFS, pela API S3 (DEV-0207, ADR-018). O bucket é
 * lido sem credencial e sem listagem pela borda; só esta identidade grava. Cada GIF ganha um UUID aleatório como nome,
 * que não dá para adivinhar.
 */
@Component
class S3ExerciseMediaStorage implements ExerciseMediaStorage {

    /** O nome que a borda (Traefik e nginx) e o domínio conhecem: não é configurável. */
    static final String BUCKET = "fithub-exercise-media";

    private final S3Client client;
    private final AtomicBoolean bucketReady = new AtomicBoolean();

    S3ExerciseMediaStorage(
            @Value("${fithub.storage.endpoint}") String endpoint,
            @Value("${fithub.storage.region}") String region,
            @Value("${fithub.storage.access-key}") String accessKey,
            @Value("${fithub.storage.secret-key}") String secretKey) {
        var credentials = StaticCredentialsProvider.create(AwsBasicCredentials.create(accessKey, secretKey));
        // SeaweedFS (e o MinIO) pedem o bucket no caminho, não no subdomínio.
        var pathStyle = S3Configuration.builder().pathStyleAccessEnabled(true).build();
        this.client = S3Client.builder()
                .endpointOverride(URI.create(endpoint))
                .region(Region.of(region))
                .credentialsProvider(credentials)
                .serviceConfiguration(pathStyle)
                .httpClient(UrlConnectionHttpClient.create())
                .build();
    }

    @Override
    public String store(Path gif) {
        ensureBucket();
        String key = UUID.randomUUID() + ".gif";
        // O putObject só volta depois da resposta de sucesso do S3; qualquer falha lança antes do caminho existir.
        client.putObject(
                PutObjectRequest.builder()
                        .bucket(BUCKET)
                        .key(key)
                        .contentType("image/gif")
                        .build(),
                RequestBody.fromFile(gif));
        return "/" + BUCKET + "/" + key;
    }

    /**
     * Cria o bucket na primeira gravação (ambiente local e testes); em produção a identidade do training-service o
     * cria, e a leitura anônima vem da configuração do SeaweedFS (DEV-0206). Não roda na subida: o serviço sobe mesmo
     * sem o armazenamento no ar.
     */
    private void ensureBucket() {
        if (bucketReady.get()) {
            return;
        }
        try {
            client.headBucket(HeadBucketRequest.builder().bucket(BUCKET).build());
        } catch (NoSuchBucketException missing) {
            client.createBucket(CreateBucketRequest.builder().bucket(BUCKET).build());
        } catch (S3Exception other) {
            if (other.statusCode() != 404) {
                throw other;
            }
            client.createBucket(CreateBucketRequest.builder().bucket(BUCKET).build());
        }
        bucketReady.set(true);
    }
}
