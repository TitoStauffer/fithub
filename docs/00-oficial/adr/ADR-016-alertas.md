# ADR-016 — Alertas no Grafana, com o envio por e-mail desligado até o e-mail do domínio

- **Status:** aceita (pedido do Tito em 28/11/2026)
- **Data:** 28/11/2026
- **Tarefa:** DEV-0192 (#373)

## Contexto

O `otel-lgtm` da produção (ADR-013, ADR-014) já recebe:

- os logs no Loki;
- os traces no Tempo;
- as métricas no Prometheus: as de sucesso (DEV-0113) e as padrão do Spring, como requisições HTTP pelo modelo da rota, JVM e pool do banco.

Nenhuma regra avisa quando algo dá errado. Um serviço fora do ar, um pico de 5xx ou o webhook do Asaas falhando só aparecem para quem abrir o Grafana. O webhook falhando sem aviso deixa o profissional pagante com a assinatura vencida, e o Asaas para de mandar os eventos depois de algumas falhas.

O e-mail que receberia os alertas ainda não existe: o domínio não foi comprado.

## Decisão

1. **Alertas gerenciados pelo próprio Grafana do `otel-lgtm`:**
   - as regras ficam provisionadas por arquivo (`infra/observability/grafana/fithub-alertas.yaml`), montado nos dois composes;
   - são avaliadas a cada minuto e aparecem em **Alerting** no Grafana.

2. **Cinco regras:**

   | Regra | Fonte | Dispara quando |
   |---|---|---|
   | Serviço sem sinal | Prometheus | um dos quatro serviços fica sem `process_uptime_milliseconds` por 5 minutos, mais 2 de espera |
   | Erros 5xx | Prometheus | mais de 5% de 5xx em 10 minutos, com pelo menos 20 requisições |
   | Webhook do Asaas com erro | Prometheus | qualquer 5xx no `POST /webhooks/asaas` em 15 minutos, inclusive a primeira falha de uma série nova |
   | Mensagem na fila de erro (`.dlq`) | Loki | linha do `RejectAndDontRequeueRecoverer`, que manda a mensagem que esgotou as tentativas para a `.dlq`, em 15 minutos |
   | Erro inesperado | Loki | linha `ERROR` de um serviço em 10 minutos |

3. **Envio por e-mail desligado por padrão:**
   - a política manda tudo para o destino "FitHub e-mail", com o endereço em `FITHUB_ALERT_EMAIL`;
   - o SMTP do Grafana usa o mesmo do convite e da verificação do cadastro (`SMTP_*`);
   - o envio só liga com `FITHUB_ALERT_EMAIL_ENABLED=true` (`GF_SMTP_ENABLED`). Até lá, as regras são avaliadas e nada sai;
   - o remetente é próprio (`FITHUB_ALERT_EMAIL_FROM`), com um padrão válido (`alertas@fithub.invalid`). O Grafana valida o remetente na subida mesmo com o envio desligado, e um endereço inválido derruba o `otel-lgtm` inteiro, com os logs e as métricas. Usar o `KEYCLOAK_MAIL_FROM` amarraria a observabilidade a esse campo;
   - para ligar, basta configurar o `.env`, sem mudar código.

4. **Nenhum alerta aponta uma pessoa:**
   - as regras do Prometheus agregam só por serviço (`job`), e as do Loki só contam linhas por serviço (`service_name`);
   - o texto do alerta cita só o serviço;
   - a linha da `.dlq` traz os cabeçalhos da mensagem, e é por isso que a regra só conta.

   O `prod.test.mjs` garante essas três coisas.

## Alternativas consideradas

- **Alertmanager e Prometheus com regras próprias:** pede mais configuração e mais containers. O Grafana do `otel-lgtm` já tem o motor de alertas e lê as três fontes.
- **Métricas do RabbitMQ (profundidade da `.dlq`):** pede expor o plugin Prometheus do broker e coletá-lo. A linha do log cobre a entrada na `.dlq` sem mudar o broker.
- **Envio por outro canal (Telegram, Slack):** pede conta e token externos. O e-mail do domínio é o canal previsto.
- **Deixar as regras pausadas até o e-mail existir:** quem abre o Grafana perderia o estado dos alertas. Avaliar sem enviar já ajuda no beta.

## Consequências

- No Grafana (túnel SSH), **Alerting → Alert rules** mostra o estado de cada regra desde já.
- Com o envio desligado, o Grafana tenta notificar e registra a falha do SMTP no próprio log. Nada sai da VPS.
- O Grafana passa a receber a senha do SMTP. O acesso a ele é só por túnel SSH, e quem tem o túnel já tem o `.env`.
- A taxa de 5xx não vê a primeira falha de cada série nova, porque o contador nasce com ela. O erro repetido aparece. O webhook, em que uma falha já importa, tem o termo da série nova.
- Os links do e-mail apontam para `http://localhost:3000`, que é o endereço do túnel.
