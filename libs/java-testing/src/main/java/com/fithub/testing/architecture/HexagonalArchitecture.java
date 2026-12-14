package com.fithub.testing.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.methods;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.Architectures.layeredArchitecture;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaAnnotation;
import com.tngtech.archunit.core.domain.JavaMethod;
import com.tngtech.archunit.core.domain.properties.HasAnnotations;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Regras da arquitetura de cada serviço (ENGENHARIA.md §5). O serviço as aplica no próprio pacote:
 *
 * <pre>{@code
 * @AnalyzeClasses(packagesOf = AccountServiceApplication.class, importOptions = ImportOption.DoNotIncludeTests.class)
 * class ArchitectureTest {
 *     @ArchTest
 *     static final ArchTests hexagonal = ArchTests.in(HexagonalArchitecture.class);
 * }
 * }</pre>
 *
 * <p>Os pacotes das camadas são ancorados em {@code com.fithub.<servico>}, para que um pacote de
 * terceiros com o mesmo nome (por exemplo um {@code ...application...} do Spring) nunca conte como
 * camada. Camada ainda vazia não falha a regra: um serviço recém-criado só tem {@code interfaces}.
 */
public final class HexagonalArchitecture {

    static final String DOMAIN = "com.fithub.*.domain..";
    static final String APPLICATION = "com.fithub.*.application..";
    static final String INFRASTRUCTURE = "com.fithub.*.infrastructure..";
    static final String INTERFACES = "com.fithub.*.interfaces..";

    /** Domínio puro: nada de Spring, JPA/Hibernate nem da java-commons (que é Spring). */
    @ArchTest
    public static final ArchRule domainIsFrameworkFree = noClasses()
            .that()
            .resideInAPackage(DOMAIN)
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage(
                    "org.springframework..",
                    "jakarta.persistence..",
                    "org.hibernate..",
                    "jakarta.transaction..",
                    "com.fithub.commons..")
            .allowEmptyShould(true)
            .because("o domínio não depende de Spring nem de JPA (ENGENHARIA.md §5)");

    /** Caso de uso orquestra portas; persistência, mensageria e HTTP ficam nos adaptadores. */
    @ArchTest
    public static final ArchRule applicationIsAdapterFree = noClasses()
            .that()
            .resideInAPackage(APPLICATION)
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage(
                    "jakarta.persistence..",
                    "org.hibernate..",
                    "org.springframework.data..",
                    "org.springframework.amqp..",
                    "org.springframework.web..",
                    "jakarta.servlet..")
            .allowEmptyShould(true)
            .because("JPA, RabbitMQ e HTTP ficam em infrastructure e interfaces");

    /**
     * Direção das dependências: tudo aponta para o domínio. Adaptadores (infrastructure e interfaces)
     * não se conhecem nem são conhecidos pelo núcleo.
     */
    @ArchTest
    public static final ArchRule layersPointInward = layeredArchitecture()
            .consideringOnlyDependenciesInLayers()
            .withOptionalLayers(true)
            .layer("Domain")
            .definedBy(DOMAIN)
            .layer("Application")
            .definedBy(APPLICATION)
            .layer("Infrastructure")
            .definedBy(INFRASTRUCTURE)
            .layer("Interfaces")
            .definedBy(INTERFACES)
            .whereLayer("Interfaces")
            .mayNotBeAccessedByAnyLayer()
            .whereLayer("Infrastructure")
            .mayNotBeAccessedByAnyLayer()
            .whereLayer("Application")
            .mayOnlyBeAccessedByLayers("Interfaces", "Infrastructure")
            .whereLayer("Domain")
            .mayOnlyBeAccessedByLayers("Application", "Infrastructure", "Interfaces");

    /**
     * Todo código mora numa das quatro camadas, menos a classe {@code @SpringBootApplication} na raiz.
     * Sem esta regra, um pacote com nome errado escaparia de todas as outras em silêncio.
     */
    @ArchTest
    public static final ArchRule everyClassBelongsToALayer = classes()
            .should()
            .resideInAnyPackage(DOMAIN, APPLICATION, INFRASTRUCTURE, INTERFACES)
            .orShould()
            .beAnnotatedWith(SpringBootApplication.class)
            .because("o serviço segue domain / application / infrastructure / interfaces (ENGENHARIA.md §5)");

    /** A expressão que abre o painel de admin (ADR-021). */
    static final String ADMIN_EXPRESSION = "hasRole('ADMIN')";

    private static final String PRE_AUTHORIZE = "org.springframework.security.access.prepost.PreAuthorize";
    private static final String WEB_ANNOTATIONS = "org.springframework.web.bind.annotation.";
    private static final List<String> MAPPINGS = Stream.of(
                    "RequestMapping", "GetMapping", "PostMapping", "PutMapping", "DeleteMapping", "PatchMapping")
            .map(WEB_ANNOTATIONS::concat)
            .toList();

    /**
     * Painel de admin (DEV-0245, ADR-021): toda rota em {@code /admin/**} exige o papel admin no próprio
     * controller, com {@code @PreAuthorize("hasRole('ADMIN')")} no método ou na classe. O filtro da
     * java-commons já recusa quem não tem o papel; esta regra impede que a rota dependa só dele e que um
     * {@code @PreAuthorize} do método troque o papel da classe por outro. Vale para todo serviço que aplica
     * estas regras, inclusive os que ainda não têm rota de admin.
     */
    @ArchTest
    public static final ArchRule adminRoutesRequireTheAdminRole = methods()
            .that(mapAnAdminRoute())
            .should(requireTheAdminRole())
            .allowEmptyShould(true)
            .because("o admin nunca vê dado de saúde e toda rota dele é só do papel admin (ADR-021)");

    private static DescribedPredicate<JavaMethod> mapAnAdminRoute() {
        return DescribedPredicate.describe("map a route under /admin", method -> {
            List<String> prefixes = method.getOwner()
                    .tryGetAnnotationOfType(WEB_ANNOTATIONS + "RequestMapping")
                    .map(HexagonalArchitecture::paths)
                    .orElse(List.of(""));
            return MAPPINGS.stream()
                    .flatMap(type -> method.tryGetAnnotationOfType(type).stream())
                    .flatMap(mapping -> paths(mapping).stream())
                    .anyMatch(path -> prefixes.stream().anyMatch(prefix -> isAdminRoute(prefix + "/" + path)));
        });
    }

    private static boolean isAdminRoute(String path) {
        String normalized = ("/" + path).replaceAll("/+", "/");
        return normalized.equals("/admin") || normalized.equals("/admin/") || normalized.startsWith("/admin/");
    }

    /** Os caminhos da anotação ({@code value} ou {@code path}); sem caminho, o da classe vale sozinho. */
    private static List<String> paths(JavaAnnotation<?> mapping) {
        List<String> paths = Stream.of("value", "path")
                .flatMap(property -> mapping.get(property).stream())
                .flatMap(value -> value instanceof Object[] array ? Stream.of(array) : Stream.of(value))
                .map(String::valueOf)
                .toList();
        return paths.isEmpty() ? List.of("") : paths;
    }

    private static ArchCondition<JavaMethod> requireTheAdminRole() {
        return new ArchCondition<>("be annotated with @PreAuthorize(\"" + ADMIN_EXPRESSION + "\")") {
            @Override
            public void check(JavaMethod method, ConditionEvents events) {
                // O @PreAuthorize do método substitui o da classe no Spring: vale o mais próximo.
                Optional<String> expression = preAuthorize(method).or(() -> preAuthorize(method.getOwner()));
                boolean admin = expression.filter(ADMIN_EXPRESSION::equals).isPresent();
                String message = method.getFullName() + " responde em /admin com "
                        + expression
                                .map(value -> "@PreAuthorize(\"" + value + "\")")
                                .orElse("nenhum @PreAuthorize");
                events.add(new SimpleConditionEvent(method, admin, message));
            }
        };
    }

    private static Optional<String> preAuthorize(HasAnnotations<?> annotated) {
        return annotated
                .tryGetAnnotationOfType(PRE_AUTHORIZE)
                .flatMap(annotation -> annotation.get("value"))
                .map(String::valueOf);
    }

    private HexagonalArchitecture() {}
}
