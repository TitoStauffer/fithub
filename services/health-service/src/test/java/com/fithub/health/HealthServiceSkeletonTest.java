package com.fithub.health;

import com.fithub.testing.service.ServiceSkeletonContract;

/** O serviço sobe contra Postgres e RabbitMQ reais com health, OpenAPI, segurança e migrations. */
class HealthServiceSkeletonTest extends ServiceSkeletonContract {

    // Os consumidores dos vínculos, do Plus e da exclusão de conta chegam na DEV-0316 (ADR-019, item 2).
    @Override
    protected boolean consumesFromOtherServices() {
        return false;
    }
}
