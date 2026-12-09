package com.fithub.testing.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zaxxer.hikari.HikariDataSource;
import java.io.IOException;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.Declarables;
import org.springframework.amqp.core.Exchange;
import org.springframework.amqp.core.Queue;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/**
 * O que todo serviço entrega desde o esqueleto (DEV-0015). Cada serviço tem uma subclasse vazia:
 *
 * <pre>{@code
 * class AccountServiceSkeletonTest extends ServiceSkeletonContract {
 * }
 * }</pre>
 */
public abstract class ServiceSkeletonContract extends ServiceIntegrationTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private DataSource dataSource;

    @Value("${spring.application.name}")
    private String serviceName;

    @Value("${fithub.messaging.exchange:}")
    private String ownExchange;

    @Autowired
    private ApplicationContext context;

    /**
     * Se o serviço já consome eventos de outro. Um serviço novo pode subir antes dos consumidores (o health-service na
     * DEV-0315, que ganha os seus na DEV-0316): ele sobrescreve com {@code false}, e o contrato passa a exigir que não
     * haja exchange, binding nem fila de outro serviço. O primeiro consumidor derruba esse teste até a troca voltar.
     */
    protected boolean consumesFromOtherServices() {
        return true;
    }

    private void assertConsumes(List<?> declared) {
        if (consumesFromOtherServices()) {
            assertThat(declared).as("o serviço consome de outro serviço").isNotEmpty();
        } else {
            assertThat(declared)
                    .as("o serviço ainda não consome de outro serviço")
                    .isEmpty();
        }
    }

    @Test
    void healthIsPublicAndUpWithDatabaseAndBroker() throws Exception {
        // O status agregado só fica UP com os indicadores do Postgres e do RabbitMQ saudáveis.
        mvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
        mvc.perform(get("/actuator/health/readiness"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void openApiIsPublicAndDescribesTheServiceAndTheBearerToken() throws Exception {
        mvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.info.title").value(serviceName))
                .andExpect(jsonPath("$.components.securitySchemes.bearer.type").value("http"))
                .andExpect(
                        jsonPath("$.components.securitySchemes.bearer.scheme").value("bearer"))
                .andExpect(jsonPath("$.security[0].bearer").isArray());
    }

    @Test
    void openApiMatchesTheContractCommittedForTheApps() throws Exception {
        // DEV-0022: o JSON versionado em packages/api-types/openapi é a fonte dos tipos dos apps.
        String live = mvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        OpenApiContract.verify(serviceName, live);
    }

    @Test
    void everyOtherPathRequiresATokenAndAnswersWithProblemDetails() throws Exception {
        // Vem da java-commons: o serviço não abre nada além de health e OpenAPI.
        mvc.perform(get("/actuator/env"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith("application/problem+json"))
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    void serviceAndCommonsMigrationsAreApplied() {
        JdbcClient jdbc = JdbcClient.create(dataSource);
        assertThat(successfulVersions(jdbc, "flyway_schema_history")).contains("1");
        assertThat(successfulVersions(jdbc, "flyway_fithub_commons_history")).contains("1");
        assertThat(jdbc.sql("select to_regclass('fithub_outbox_event') is not null")
                        .query(Boolean.class)
                        .single())
                .isTrue();
    }

    // O serviço só declara a própria exchange: as dos outros vêm do administrador do broker, e o usuário do serviço
    // não tem permissão de configurá-las, o que incluiria apagá-las (DEV-0177).
    @Test
    void theServiceDeclaresNoExchangeOfAnotherService() {
        List<Exchange> exchanges = Stream.concat(
                        context.getBeansOfType(Exchange.class).values().stream(),
                        context.getBeansOfType(Declarables.class).values().stream()
                                .flatMap(declarables -> declarables.getDeclarablesByType(Exchange.class).stream()))
                .toList();
        List<Exchange> others = exchanges.stream()
                .filter(exchange -> !exchange.getName().equals(ownExchange))
                .toList();

        assertConsumes(others);
        assertThat(others)
                .allSatisfy(exchange -> assertThat(exchange.shouldDeclare())
                        .as(exchange.getName())
                        .isFalse());
    }

    // Todo binding do serviço já existe antes de ele subir, declarado pelo rabbitmq-users a partir do arquivo de
    // topologia (DEV-0271): sem isso, o evento que outro serviço publica na própria subida (uma republicação) se perde
    // sem rota até o consumidor novo declarar o binding.
    @Test
    void everyBindingIsDeclaredByTheBrokerAdministratorBeforeTheService() throws IOException {
        Set<String> topology;
        try (Stream<String> lines = Files.lines(ServiceIntegrationTest.TOPOLOGY_DIRECTORY.resolve("topology"))) {
            topology = lines.filter(line -> !line.isBlank() && !line.startsWith("#"))
                    .map(String::strip)
                    .collect(Collectors.toSet());
        }
        List<String> bindings = Stream.concat(
                        context.getBeansOfType(Binding.class).values().stream(),
                        context.getBeansOfType(Declarables.class).values().stream()
                                .flatMap(declarables -> declarables.getDeclarablesByType(Binding.class).stream()))
                .filter(binding -> binding.getDestinationType() == Binding.DestinationType.QUEUE)
                .map(binding -> binding.getDestination() + " " + binding.getExchange() + " " + binding.getRoutingKey())
                .toList();

        assertConsumes(bindings);
        assertThat(topology).as("infra/compose/rabbitmq/topology").containsAll(bindings);
    }

    // A fila que o rabbitmq-users declarou tem os argumentos que o serviço declara (DEV-0271). Com argumentos
    // diferentes, o RabbitMQ recusa a redeclaração do serviço, o Spring só registra o erro e segue, e a fila fica com a
    // DLQ do script: a diferença tem que falhar aqui, e não passar despercebida em produção.
    @Test
    void theBrokerQueuesHaveTheArgumentsTheServiceDeclares() throws Exception {
        var listing = RABBITMQ.execInContainer(
                "rabbitmqctl", "list_queues", "name", "arguments", "--formatter", "json", "-q");
        assertThat(listing.getExitCode()).as(listing.getStderr()).isZero();
        List<String> brokerQueues = listing.getStdout().lines().toList();
        List<Queue> queues = Stream.concat(
                        context.getBeansOfType(Queue.class).values().stream(),
                        context.getBeansOfType(Declarables.class).values().stream()
                                .flatMap(declarables -> declarables.getDeclarablesByType(Queue.class).stream()))
                .toList();

        assertConsumes(queues);
        for (Queue queue : queues) {
            String broker = brokerQueues.stream()
                    .filter(line -> line.contains("\"name\":\"" + queue.getName() + "\""))
                    .findFirst()
                    .orElseThrow(() -> new AssertionError("Fila " + queue.getName() + " fora do broker"));
            Map<String, Object> arguments = queue.getArguments();
            for (Map.Entry<String, Object> argument : arguments.entrySet()) {
                assertThat(broker)
                        .as(queue.getName())
                        .contains("[\"" + argument.getKey() + "\",\"longstr\",\"" + argument.getValue() + "\"]");
            }
            assertThat(broker.split("x-dead-letter", -1).length - 1)
                    .as(queue.getName() + ": argumentos de DLQ no broker")
                    .isEqualTo((int) arguments.keySet().stream()
                            .filter(key -> key.startsWith("x-dead-letter"))
                            .count());
        }
    }

    // O driver do Postgres sem o Detail na mensagem de erro, no pool de verdade do serviço (DEV-0183): o padrão da
    // java-commons pode ser sobrescrito, e um serviço que o religasse passaria a levar a linha recusada ao log. Vale
    // também para o batch, que o Hibernate 7 liga por padrão: com o Detail, a entrada recusada vem com os valores.
    @Test
    void postgresDriverOmitsTheErrorDetail() throws Exception {
        HikariDataSource pool = dataSource.unwrap(HikariDataSource.class);
        assertThat(pool.getDataSourceProperties().getProperty("logServerErrorDetail"))
                .isEqualTo("false");
    }

    private static List<String> successfulVersions(JdbcClient jdbc, String historyTable) {
        // Nome de tabela fixo deste teste, nunca entrada externa.
        return jdbc.sql("select version from " + historyTable + " where success and version is not null")
                .query(String.class)
                .list();
    }
}
