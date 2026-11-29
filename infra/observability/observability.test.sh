#!/bin/sh
# Teste de ponta a ponta da observabilidade (DEV-0109), contra o otel-lgtm do compose de desenvolvimento já de pé
# (perfil "observability", com a pasta .logs criada antes de subir). Uso, a partir da raiz:
#   sh infra/observability/observability.test.sh
# Manda um span por OTLP e escreve uma linha de log no formato ECS dos serviços, com o mesmo traceId, e confere que
# o Tempo tem o trace e que o Loki tem a linha, ligada ao trace e só com a mensagem no corpo.
set -eu

grafana="http://127.0.0.1:${GRAFANA_PORT:-3000}"
otlp="http://127.0.0.1:${OTLP_HTTP_PORT:-4318}"
service="fithub-observability-test"
[ -d .logs ] || { echo "A pasta .logs não existe: crie antes de subir o compose." >&2; exit 1; }

trace=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
span=$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')
log=".logs/$service-$trace.log"
# Serviço fictício dos sinais que disparam os alertas: termina em "-service", como os filtros das regras pedem.
alert_service="fithub-alerta-teste-service"
alert_log=".logs/$alert_service-$trace.log"
trap 'rm -f "$log" "$alert_log"' EXIT

fail() {
  echo "FALHOU: $1" >&2
  exit 1
}
# Repete a consulta até ela passar, em tentativas a cada 2 segundos.
eventually_for() {
  tries=$1
  shift
  attempt=0
  until "$@"; do
    attempt=$((attempt + 1))
    [ "$attempt" -lt "$tries" ] || return 1
    sleep 2
  done
}
# Os componentes gravam em lote: até 2 minutos.
eventually() {
  eventually_for 60 "$@"
}

# Sinais dos alertas (DEV-0192), mandados primeiro para a espera da avaliação correr junto com o resto do teste:
# - uma linha do RejectAndDontRequeueRecoverer em WARN, que é como ele registra a mensagem mandada para a .dlq;
# - uma linha ERROR;
# - 30 respostas 500 no webhook do Asaas: um contador que sai de 0 e chega a 30 em um minuto.
now=$(date +%s)
printf '%s\n%s\n' \
  "{\"@timestamp\":\"$(date -u +%Y-%m-%dT%H:%M:%S.000Z)\",\"log\":{\"level\":\"WARN\",\
\"logger\":\"org.springframework.amqp.rabbit.retry.RejectAndDontRequeueRecoverer\"},\"process\":{\"pid\":1,\
\"thread\":{\"name\":\"main\"}},\"service\":{\"name\":\"$alert_service\"},\"message\":\"Retries exhausted for message\",\
\"ecs\":{\"version\":\"8.11\"}}" \
  "{\"@timestamp\":\"$(date -u +%Y-%m-%dT%H:%M:%S.000Z)\",\"log\":{\"level\":\"ERROR\",\"logger\":\"teste\"},\
\"process\":{\"pid\":1,\"thread\":{\"name\":\"main\"}},\"service\":{\"name\":\"$alert_service\"},\
\"message\":\"erro de teste dos alertas\",\"ecs\":{\"version\":\"8.11\"}}" >"$alert_log"
webhook_point() {
  printf '{"startTimeUnixNano":"%s000000000","timeUnixNano":"%s000000000","count":"%s","sum":%s,"bucketCounts":["%s"],
    "explicitBounds":[],"attributes":[{"key":"method","value":{"stringValue":"POST"}},
    {"key":"uri","value":{"stringValue":"/webhooks/asaas"}},{"key":"status","value":{"stringValue":"500"}}]}' \
    "$((now - 120))" "$1" "$2" "$2" "$2"
}
curl -sf -X POST "$otlp/v1/metrics" -H 'Content-Type: application/json' -d "{\"resourceMetrics\":[{
  \"resource\":{\"attributes\":[{\"key\":\"service.name\",\"value\":{\"stringValue\":\"$alert_service\"}}]},
  \"scopeMetrics\":[{\"metrics\":[{\"name\":\"http.server.requests\",\"unit\":\"ms\",\"histogram\":{
    \"aggregationTemporality\":2,\"dataPoints\":[$(webhook_point "$((now - 60))" 0),$(webhook_point "$now" 30)]}}]}]}]}" \
  >/dev/null || fail "o coletor recusou as respostas do webhook por OTLP"

end=$(date +%s)
curl -sf -X POST "$otlp/v1/traces" -H 'Content-Type: application/json' -d "{\"resourceSpans\":[{
  \"resource\":{\"attributes\":[{\"key\":\"service.name\",\"value\":{\"stringValue\":\"$service\"}}]},
  \"scopeSpans\":[{\"spans\":[{\"traceId\":\"$trace\",\"spanId\":\"$span\",\"name\":\"GET /teste\",\"kind\":2,
    \"startTimeUnixNano\":\"$((end - 1))000000000\",\"endTimeUnixNano\":\"${end}000000000\"}]}]}]}" >/dev/null \
  || fail "o coletor recusou o span por OTLP"

# A mesma forma das linhas da java-commons (logging.structured.format.file=ecs).
printf '%s\n' "{\"@timestamp\":\"$(date -u +%Y-%m-%dT%H:%M:%S.000Z)\",\"log\":{\"level\":\"INFO\",\"logger\":\"teste\"},\
\"process\":{\"pid\":1,\"thread\":{\"name\":\"main\"}},\"service\":{\"name\":\"$service\"},\
\"message\":\"linha de teste da observabilidade\",\"traceId\":\"$trace\",\"spanId\":\"$span\",\"ecs\":{\"version\":\"8.11\"}}" >"$log"

has_trace() {
  curl -sf "$grafana/api/datasources/proxy/uid/tempo/api/traces/$trace" | grep -q "$service"
}
eventually has_trace || fail "o Tempo não mostrou o trace $trace"

loki_line() {
  curl -sf -G "$grafana/api/datasources/proxy/uid/loki/loki/api/v1/query_range" \
    --data-urlencode "query={service_name=\"$service\"} | trace_id=\"$trace\"" \
    --data-urlencode "since=10m"
}
has_line() {
  loki_line | grep -q '"linha de teste da observabilidade"'
}
eventually has_line || fail "o Loki não mostrou a linha de log com o traceId $trace"
loki_line | grep -q '\\"process\\"' && fail "o corpo da linha no Loki ficou com o JSON inteiro, não só a mensagem"

# Métricas de sucesso (DEV-0113): uma métrica agregada por OTLP chega ao Prometheus com o nome que o painel usa
# (pontos viram sublinhados), e o painel está provisionado.
now=$(date +%s)
curl -sf -X POST "$otlp/v1/metrics" -H 'Content-Type: application/json' -d "{\"resourceMetrics\":[{
  \"resource\":{\"attributes\":[{\"key\":\"service.name\",\"value\":{\"stringValue\":\"$service\"}}]},
  \"scopeMetrics\":[{\"metrics\":[{\"name\":\"fithub.links.active\",\"gauge\":{\"dataPoints\":[{\"asInt\":\"4\",
    \"timeUnixNano\":\"${now}000000000\",\"attributes\":[{\"key\":\"type\",\"value\":{\"stringValue\":\"PERSONAL\"}}]}]}}]}]}]}" \
  >/dev/null || fail "o coletor recusou a métrica por OTLP"
has_metric() {
  curl -sf -G "$grafana/api/datasources/proxy/uid/prometheus/api/v1/query" \
    --data-urlencode "query=fithub_links_active{job=\"$service\",type=\"PERSONAL\"}" | grep -q '"4"'
}
eventually has_metric || fail "o Prometheus não mostrou a métrica fithub_links_active"
curl -sf -o /dev/null "$grafana/api/dashboards/uid/fithub-metricas" || fail "o painel das métricas de sucesso não foi provisionado"

# Alertas (DEV-0192): as cinco regras e o destino de e-mail sobem provisionados, e cada regra é avaliada sem erro
# de consulta (nome de métrica, rótulo ou sintaxe errados aparecem como health "error").
rules=$(curl -sf "$grafana/api/v1/provisioning/alert-rules") || fail "o Grafana não listou as regras de alerta"
for uid in fithub-service-down fithub-http-5xx fithub-asaas-webhook fithub-consumer-dlq fithub-log-error; do
  printf '%s' "$rules" | grep -q "\"uid\":\"$uid\"" || fail "a regra de alerta $uid não foi provisionada"
done
curl -sf "$grafana/api/v1/provisioning/contact-points" | grep -q '"uid":"fithub-email"' \
  || fail "o destino de e-mail dos alertas não foi provisionado"
# Antes da primeira avaliação, a regra já diz "ok", com lastEvaluation zerada: espera as cinco serem avaliadas.
evaluated() {
  state=$(curl -sf "$grafana/api/prometheus/grafana/api/v1/rules") || return 1
  printf '%s' "$state" | grep -q '"lastEvaluation":"0001-' && return 1
  [ "$(printf '%s' "$state" | grep -o '"health":"ok"' | wc -l)" -eq 5 ]
}
eventually evaluated || fail "as regras de alerta não foram avaliadas sem erro: $(curl -s "$grafana/api/prometheus/grafana/api/v1/rules" | grep -o '"lastError":"[^"]*"' | head -3)"

# Avaliar sem erro não prova que a regra dispara: com noDataState OK, um rótulo errado deixa a regra calada para
# sempre. Cada sinal mandado no começo tem de levar a sua regra a disparar para o serviço fictício.
has_webhook_metric() {
  curl -sf -G "$grafana/api/datasources/proxy/uid/prometheus/api/v1/query" \
    --data-urlencode "query=http_server_requests_milliseconds_count{job=\"$alert_service\",status=\"500\"}" \
    | grep -q '"30"'
}
eventually has_webhook_metric || fail "o Prometheus não mostrou o contador http_server_requests_milliseconds_count"
firing() {
  curl -sf "$grafana/api/prometheus/grafana/api/v1/rules" | node -e '
    let body = "";
    process.stdin.on("data", (chunk) => (body += chunk)).on("end", () => {
      const [title, service] = process.argv.slice(1);
      const rule = JSON.parse(body).data.groups.flatMap((group) => group.rules).find((r) => r.name === title);
      const alerts = rule?.alerts ?? [];
      const fired = alerts.some((a) => a.state === "Alerting" && (a.labels.job ?? a.labels.service_name) === service);
      process.exit(fired ? 0 : 1);
    });' "$1" "$alert_service"
}
# A avaliação é a cada minuto, e o sinal precisa chegar antes dela: até 4 minutos.
for title in "Mensagem na fila de erro (.dlq)" "Erro inesperado" "Webhook do Asaas com erro" "Erros 5xx"; do
  eventually_for 120 firing "$title" || fail "a regra \"$title\" não disparou para $alert_service com o sinal do teste"
done

echo "Observabilidade: OK."
