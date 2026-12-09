package com.fithub.health;

import java.time.Clock;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.context.annotation.Bean;

/** health-service: dados de saúde do celular, com aceite por profissional (ADR-019). */
@SpringBootApplication
@ConfigurationPropertiesScan
public class HealthServiceApplication {

    public static void main(String[] args) {
        SpringApplication.run(HealthServiceApplication.class, args);
    }

    /** Relógio das datas de gravação; os testes podem trocar. */
    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }
}
