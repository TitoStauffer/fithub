#!/bin/sh
# Teste de fumaça do compose de produção (DEV-0110), sem os quatro serviços (as imagens deles estão no GHCR). Sobe o
# Traefik, o Keycloak em modo de produção, o SeaweedFS, o backup e o otel-lgtm com valores de teste, e confere a borda
# com o certificado padrão do Traefik (o Let's Encrypt não emite para fithub.localhost). Uso, a partir da raiz:
#   sh infra/compose/prod-smoke.test.sh
# Portas: FITHUB_HTTP_PORT e FITHUB_HTTPS_PORT (padrão 8880 e 8443), GRAFANA_PORT e KEYCLOAK_ADMIN_PORT.
set -eu

domain=fithub.localhost
http=${FITHUB_HTTP_PORT:-8880}
https=${FITHUB_HTTPS_PORT:-8443}
work=$(mktemp -d)
env_file="$work/.env"
# Valores só deste teste, um diferente por variável (smoke-<NOME>), para as senhas e as identidades do S3 não
# coincidirem; o servidor ACME de staging, para não chamar o de produção.
sed -e "s/^FITHUB_DOMAIN=.*/FITHUB_DOMAIN=$domain/" -e 's/^\([A-Z0-9_]*\)=<[a-z-]*>$/\1=smoke-\1/' \
  -e 's/<[a-z-]*>/teste-smoke/g' infra/compose/.env.prod.example >"$env_file"
printf 'ACME_CA_SERVER=https://acme-staging-v02.api.letsencrypt.org/directory\nFITHUB_HTTP_PORT=%s\nFITHUB_HTTPS_PORT=%s\n' \
  "$http" "$https" >>"$env_file"
compose="docker compose -p fithub-smoke -f infra/compose/docker-compose.prod.yml --env-file $env_file"
export FITHUB_IMAGE_TAG=0000000000000000000000000000000000000000
cleanup() {
  $compose down -v >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

fail() {
  echo "FALHOU: $1" >&2
  $compose ps -a >&2 || true
  $compose logs --tail 30 traefik keycloak otel-lgtm >&2 || true
  exit 1
}
edge() {
  curl -sk --resolve "$domain:$https:127.0.0.1" "$@"
}

$compose up -d --wait --wait-timeout 420 traefik keycloak seaweedfs rabbitmq backup otel-lgtm || fail "o compose não subiu saudável"
# O rabbitmq-users roda e termina: no deploy, os serviços dependem dele (service_completed_successfully), e o
# up --wait aceita a saída 0; sem os serviços, ele roda aqui pelo run.
$compose run --rm rabbitmq-users >/dev/null || fail "o rabbitmq-users não criou os usuários dos serviços"
# O postgres-databases cria o banco de um serviço novo num volume que já tem dados (DEV-0315): o init-databases.sh já
# rodou na primeira subida do postgres, e a segunda rodada não pode falhar com o que já existe.
$compose run --rm postgres-databases >/dev/null || fail "o postgres-databases falhou com os bancos já criados"
$compose run --rm postgres-databases >/dev/null || fail "o postgres-databases não é idempotente"
$compose exec -T postgres psql -U postgres -d postgres -tAc "select count(*) from pg_database where datname = 'health'" \
  | grep -qx 1 || fail "o banco health não existe"

# HTTP vira HTTPS.
location=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' --resolve "$domain:$http:127.0.0.1" "http://$domain:$http/auth/")
case "$location" in 30[178]\ https://$domain*) ;; *) fail "HTTP não redirecionou para HTTPS: $location" ;; esac

# O realm fithub responde pela borda, com o emissor público (o que os serviços conferem no token). O Keycloak fica
# saudável antes de terminar de importar o realm e responde 503 nesse meio-tempo: até 2 minutos de novas tentativas.
discovery=$(edge -f --retry 30 --retry-delay 4 --retry-all-errors \
  "https://$domain:$https/auth/realms/fithub/.well-known/openid-configuration") \
  || fail "o realm fithub não respondeu pela borda"
echo "$discovery" | grep -q "\"issuer\":\"https://$domain/auth/realms/fithub\"" || fail "o emissor do realm não é o endereço público"
edge -D - -o /dev/null "https://$domain:$https/auth/realms/fithub/.well-known/openid-configuration" \
  | grep -qi '^strict-transport-security: max-age=31536000' || fail "a borda não mandou o HSTS"

# O console de administração e o realm master ficam fora da borda.
# Esses caminhos caem na rota da web (DEV-0176), que devolve 404 para eles; sem a web de pé aqui, o Traefik responde
# 502. Os dois provam que o Keycloak não recebeu a requisição.
for path in /auth/admin/ /auth/realms/master/.well-known/openid-configuration /auth/; do
  code=$(edge -o /dev/null -w '%{http_code}' "https://$domain:$https$path")
  case "$code" in 404 | 502) ;; *) fail "a borda expôs $path ($code)" ;; esac
done

# O console de administração abre pelo túnel (127.0.0.1), com o endereço do túnel, não o domínio público.
admin_port=${KEYCLOAK_ADMIN_PORT:-8080}
console=$(curl -sf "http://127.0.0.1:$admin_port/auth/admin/master/console/") || fail "o console do Keycloak não abriu pelo 127.0.0.1"
echo "$console" | grep -q "http://localhost:$admin_port/auth" || fail "o console não usa o endereço do túnel"
echo "$console" | grep -q "https://$domain/auth/admin" && fail "o console manda o login para o domínio público"

# O bucket das fotos chega ao SeaweedFS com o caminho inteiro (resposta do S3, não do Traefik).
edge "https://$domain:$https/fithub-photos/inexistente.jpg" | grep -q '<Error>' || fail "o bucket de fotos não chegou ao S3"

# Cada identidade S3 só alcança o próprio bucket, pela borda (as URLs pré-assinadas passam por ela).
s3() {
  # $1 = serviço (CLIENT ou NUTRITION), $2 = método, $3 = caminho. Devolve o status HTTP.
  # Criar o bucket (caminho com / no fim) vai sem corpo; gravar um objeto leva um corpo qualquer.
  case "$2 $3" in PUT\ */) body= ;; PUT\ *) body=foto ;; *) body= ;; esac
  if [ -n "$body" ]; then
    edge -o /dev/null -w '%{http_code}' -X PUT --data-binary "$body" --aws-sigv4 "aws:amz:us-east-1:s3" \
      --user "smoke-$1_S3_ACCESS_KEY:smoke-$1_S3_SECRET_KEY" "https://$domain:$https$3"
  else
    edge -o /dev/null -w '%{http_code}' -X "$2" --aws-sigv4 "aws:amz:us-east-1:s3" \
      --user "smoke-$1_S3_ACCESS_KEY:smoke-$1_S3_SECRET_KEY" "https://$domain:$https$3"
  fi
}
expect() {
  # $1 = status esperado, $2 = mensagem, o resto = argumentos do s3.
  expected=$1
  message=$2
  shift 2
  got=$(s3 "$@")
  [ "$got" = "$expected" ] || fail "$message (status $got, esperava $expected)"
}
expect 200 "o client-service não criou o próprio bucket" CLIENT PUT /fithub-photos/
expect 200 "o nutrition-service não criou o próprio bucket" NUTRITION PUT /fithub-meal-photos/
expect 200 "o client-service não gravou a foto" CLIENT PUT /fithub-photos/corpo.jpg
expect 403 "o nutrition-service leu a foto corporal" NUTRITION GET /fithub-photos/corpo.jpg
expect 403 "o nutrition-service apagou a foto corporal" NUTRITION DELETE /fithub-photos/corpo.jpg
expect 403 "o client-service gravou no bucket de prato" CLIENT PUT /fithub-meal-photos/prato.jpg

# Mídias de exercício (DEV-0206, ADR-018): só o training-service grava; qualquer um lê um GIF pelo nome, com cache
# longo, mas ninguém lista o bucket nem grava sem credencial.
media=/fithub-exercise-media/0b4c7a52-6f1e-4a3e-9d2b-3c8e5f7a9b10.gif
# A borda só leva GET/HEAD de um GIF até o S3: o training grava por dentro da rede (S3_ENDPOINT), e o smoke também,
# com um curl na rede do contêiner do SeaweedFS.
seaweedfs=$($compose ps -q seaweedfs)
s3_inside() {
  # $1 = serviço, $2 = método, $3 = caminho. Devolve o status HTTP, falando direto com o gateway S3.
  case "$2 $3" in PUT\ */) body= ;; PUT\ *) body=gif ;; *) body= ;; esac
  docker run --rm --network "container:$seaweedfs" curlimages/curl:8.11.1 -s -o /dev/null -w '%{http_code}' \
    -X "$2" ${body:+--data-binary "$body"} --aws-sigv4 "aws:amz:us-east-1:s3" \
    --user "smoke-$1_S3_ACCESS_KEY:smoke-$1_S3_SECRET_KEY" "http://127.0.0.1:8333$3"
}
expect_inside() {
  expected=$1
  message=$2
  shift 2
  got=$(s3_inside "$@")
  [ "$got" = "$expected" ] || fail "$message (status $got, esperava $expected)"
}
expect_inside 200 "o training-service não criou o bucket das mídias" TRAINING PUT /fithub-exercise-media/
expect_inside 200 "o training-service não gravou a mídia" TRAINING PUT "$media"
expect_inside 403 "o client-service gravou no bucket das mídias" CLIENT PUT /fithub-exercise-media/outro.gif
expect 403 "o training-service leu a foto corporal" TRAINING GET /fithub-photos/corpo.jpg
# Pela borda, nem quem tem credencial grava nas mídias: o PUT não chega ao S3.
[ "$(s3 TRAINING PUT /fithub-exercise-media/0b4c7a52-6f1e-4a3e-9d2b-3c8e5f7a9b12.gif)" != 200 ] \
  || fail "a borda levou uma gravação de mídia até o S3"
read_media=$(edge -D - -o /dev/null "https://$domain:$https$media")
echo "$read_media" | head -n 1 | grep -q ' 200' || fail "a mídia de exercício não abriu sem credencial"
echo "$read_media" | grep -qi '^cache-control: public, max-age=31536000, immutable' || fail "a mídia saiu sem cache longo"
status=$(edge -o /dev/null -w '%{http_code}' -X PUT --data-binary gif "https://$domain:$https/fithub-exercise-media/0b4c7a52-6f1e-4a3e-9d2b-3c8e5f7a9b11.gif")
[ "$status" != 200 ] || fail "a borda aceitou gravar mídia sem credencial"
# A listagem, direto no gateway S3 (a borda nem leva a raiz do bucket até ele): a identidade anônima não tem List.
$compose exec -T seaweedfs wget -q -O /dev/null "http://127.0.0.1:8333$media" || fail "o S3 não deu a mídia sem credencial"
if $compose exec -T seaweedfs wget -q -O /dev/null "http://127.0.0.1:8333/fithub-exercise-media/" 2>/dev/null; then
  fail "o bucket das mídias foi listado sem credencial"
fi
if $compose exec -T seaweedfs wget -q -O /dev/null "http://127.0.0.1:8333/fithub-photos/corpo.jpg" 2>/dev/null; then
  fail "a foto corporal abriu sem credencial"
fi

# Na rede interna, o SeaweedFS só atende pelo gateway S3, que confere as identidades: o filer, o master e o volume
# ficam no loopback do container (Code Review do PR #322). Testado de outro container da rede, o do RabbitMQ.
for port in 8888 9333 8080 18888 19333 18080; do
  if $compose exec -T rabbitmq bash -c "exec 3<>/dev/tcp/seaweedfs/$port" 2>/dev/null; then
    fail "o SeaweedFS atende na porta $port da rede interna, sem credencial"
  fi
done
$compose exec -T rabbitmq bash -c 'exec 3<>/dev/tcp/seaweedfs/8333' || fail "o gateway S3 não atende na rede interna"

# Cada serviço tem o seu usuário no RabbitMQ: publica na própria exchange e não publica na de outro (um
# VinculoAtivado forjado). A API de gestão só atende usuário com a tag management, dada aqui só para o teste; as
# permissões nas exchanges valem igual pelo AMQP.
broker() {
  $compose exec -T rabbitmq rabbitmqadmin --non-interactive --host localhost "$@" >/dev/null 2>&1
}
admin="--username smoke-RABBITMQ_ADMIN_USER --password smoke-RABBITMQ_ADMIN_PASSWORD"
nutrition="--username nutrition --password smoke-NUTRITION_RABBITMQ_PASSWORD"
# As exchanges vêm do rabbitmq-users, que rodou acima (DEV-0177).
# shellcheck disable=SC2086 # as credenciais são argumentos separados.
broker $admin declare user --name nutrition --password smoke-NUTRITION_RABBITMQ_PASSWORD --tags management \
  || fail "não deu a tag de teste ao usuário nutrition"
# shellcheck disable=SC2086
broker $nutrition publish message --exchange fithub.nutrition --routing-key nutrition.teste.v1 --payload '{}' \
  || fail "o nutrition-service não publicou na própria exchange"
# shellcheck disable=SC2086
broker $nutrition publish message --exchange fithub.client --routing-key client.link-activated.v1 --payload '{}' \
  && fail "o nutrition-service publicou na exchange do client-service"
# configure também vale para apagar: o serviço não apaga a exchange de outro nem a recria (DEV-0177).
# shellcheck disable=SC2086
broker $nutrition delete exchange --name fithub.client && fail "o nutrition-service apagou a exchange do client-service"
# shellcheck disable=SC2086
broker $nutrition declare exchange --name fithub.client --type topic --durable true \
  && fail "o nutrition-service declarou a exchange do client-service"
# shellcheck disable=SC2086
exchanges=$($compose exec -T rabbitmq rabbitmqadmin --non-interactive --host localhost $admin list exchanges 2>/dev/null)
for service in account client training nutrition health; do
  echo "$exchanges" | grep -q "^fithub\.$service " || fail "o rabbitmq-users não declarou a exchange fithub.$service"
done
# Sem nenhum serviço de pé, o evento que o client-service publica já tem fila: a republicação na subida do produtor
# não se perde antes de o consumidor declarar o binding (DEV-0271).
client="--username client --password smoke-CLIENT_RABBITMQ_PASSWORD"
# shellcheck disable=SC2086
broker $admin declare user --name client --password smoke-CLIENT_RABBITMQ_PASSWORD --tags management \
  || fail "não deu a tag de teste ao usuário client"
# shellcheck disable=SC2086
broker $client publish message --exchange fithub.client --routing-key client.entitlement-changed.v1 --payload '{}' \
  || fail "o client-service não publicou o direito do cliente"
for queue in training.client-events nutrition.client-events; do
  # shellcheck disable=SC2086
  $compose exec -T rabbitmq rabbitmqadmin --non-interactive --host localhost $admin get messages --queue "$queue" \
    --count 1 --ack-mode ack_requeue_false 2>/dev/null | grep -q 'client.entitlement-changed.v1' \
    || fail "o direito do cliente não chegou à fila $queue antes do consumidor"
done

# Cada API tem a sua rota: sem o serviço de pé, o Traefik responde 502 (rota existe), não 404.
for service in account client training nutrition health; do
  code=$(edge -o /dev/null -w '%{http_code}' "https://$domain:$https/api/$service/actuator/health")
  [ "$code" = 502 ] || fail "a rota /api/$service respondeu $code, esperava 502 sem o serviço"
done
# A web (DEV-0176) fica em /, para qualquer caminho que nenhuma rota pegou: sem o container dela, 502.
for path in / /clientes; do
  code=$(edge -o /dev/null -w '%{http_code}' "https://$domain:$https$path")
  [ "$code" = 502 ] || fail "a rota da web em $path respondeu $code, esperava 502 sem a web"
done

# O backup está agendado e o job roda com o ambiente do container.
$compose exec -T backup grep -q '^0 3 \* \* \* .*backup.sh' /etc/crontabs/root || fail "o backup não ficou agendado"
$compose exec -T backup sh -c '. /root/backup.env && sh /scripts/backup.sh' >/dev/null || fail "o job do backup falhou"
$compose exec -T backup sh -c 'ls /backups/*/COMPLETE' >/dev/null || fail "o job do backup não gravou um backup completo"

echo "Compose de produção (fumaça): OK."
