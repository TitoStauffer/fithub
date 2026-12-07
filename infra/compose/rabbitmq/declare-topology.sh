#!/bin/sh
# Declara as filas, as DLQs e os bindings do arquivo de topologia (DEV-0271). Roda no rabbitmq-users, antes de os
# serviços subirem, e nos testes de integração dos serviços (ServiceIntegrationTest), que usam este mesmo script.
# Com o binding pronto antes do consumidor, um evento publicado na subida do produtor (a republicação de uma versão
# nova, por exemplo) fica na fila em vez de se perder sem rota. Idempotente; o serviço redeclara com os mesmos
# argumentos. Uso: sh declare-topology.sh <arquivo de topologia> [argumentos de conexão do rabbitmqadmin...]
set -eu

topology=$1
shift
grep -v '^#' "$topology" | while read -r queue exchange key; do
  [ -n "$queue" ] || continue
  rabbitmqadmin --non-interactive "$@" declare queue --name "$queue.dlq" --durable true >/dev/null
  rabbitmqadmin --non-interactive "$@" declare queue --name "$queue" --durable true \
    --arguments "{\"x-dead-letter-exchange\":\"\",\"x-dead-letter-routing-key\":\"$queue.dlq\"}" >/dev/null
  rabbitmqadmin --non-interactive "$@" declare binding --source "$exchange" --destination-type queue \
    --destination "$queue" --routing-key "$key" >/dev/null
  echo "Binding $exchange $key -> $queue pronto."
done
