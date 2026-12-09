package com.fithub.testing.service;

import java.nio.file.Path;
import java.util.List;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import org.testcontainers.utility.MountableFile;

/**
 * Base dos testes de integração de um serviço: sobe o contexto inteiro contra Postgres e RabbitMQ reais,
 * nas mesmas versões do compose de desenvolvimento (DEV-0012).
 *
 * <p>Os contêineres são únicos por JVM e iniciados uma vez: todas as classes de teste do serviço
 * reaproveitam o mesmo contexto do Spring, cujas portas continuam válidas. O Ryuk do Testcontainers os
 * remove quando a JVM termina.
 *
 * <p>O issuer do Keycloak aponta para um endereço inexistente: o decodificador do Spring só o consulta
 * ao validar um token, e testes que precisam de usuário autenticado declaram o próprio
 * {@code JwtDecoder}.
 *
 * <p>Como em produção, o administrador do broker declara as exchanges de todos os serviços, e o serviço não declara as
 * dos outros ({@code fithub.messaging.declare-source-exchanges=false}, DEV-0177). Ele também declara as filas e os
 * bindings de {@code infra/compose/rabbitmq/topology}, com o mesmo script do deploy (DEV-0271): o serviço sobe
 * redeclarando o que já existe, e um argumento de fila diferente do script derruba a subida do contexto.
 */
@SpringBootTest(
        properties = {
            "spring.security.oauth2.resourceserver.jwt.issuer-uri=http://127.0.0.1:1/realms/teste",
            "fithub.messaging.declare-source-exchanges=false"
        })
@AutoConfigureMockMvc
public abstract class ServiceIntegrationTest {

    public static final String POSTGRES_IMAGE = "postgres:17.12";
    public static final String RABBITMQ_IMAGE = "rabbitmq:4.3.8-management";

    @ServiceConnection
    protected static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(POSTGRES_IMAGE);

    /** Arquivo de topologia e script que o rabbitmq-users roda no deploy (DEV-0271). */
    static final Path TOPOLOGY_DIRECTORY =
            OpenApiContract.repositoryRoot(Path.of("").toAbsolutePath()).resolve("infra/compose/rabbitmq");

    @ServiceConnection
    protected static final RabbitMQContainer RABBITMQ = new RabbitMQContainer(RABBITMQ_IMAGE)
            .withCopyFileToContainer(
                    MountableFile.forHostPath(TOPOLOGY_DIRECTORY.resolve("declare-topology.sh")),
                    "/init/declare-topology.sh")
            .withCopyFileToContainer(
                    MountableFile.forHostPath(TOPOLOGY_DIRECTORY.resolve("topology")), "/init/topology");

    /** As exchanges {@code topic} dos serviços, que o administrador do broker declara em produção. */
    public static final List<String> EXCHANGES =
            List.of("fithub.account", "fithub.client", "fithub.training", "fithub.nutrition", "fithub.health");

    static {
        POSTGRES.start();
        RABBITMQ.start();
        for (String exchange : EXCHANGES) {
            runInBroker(
                    exchange,
                    "rabbitmqadmin",
                    "--non-interactive",
                    "declare",
                    "exchange",
                    "--name",
                    exchange,
                    "--type",
                    "topic");
        }
        runInBroker("a topologia", "sh", "/init/declare-topology.sh", "/init/topology");
    }

    private static void runInBroker(String what, String... command) {
        try {
            var result = RABBITMQ.execInContainer(command);
            if (result.getExitCode() != 0) {
                throw new IllegalStateException("O RabbitMQ de teste não declarou " + what + ": " + result.getStderr());
            }
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }
}
