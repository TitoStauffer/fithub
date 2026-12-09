#!/bin/sh
# SeaweedFS do ambiente local (ADR-006): uma identidade de administração para todos os serviços, com as chaves do
# ambiente (fithub-dev por padrão), e a leitura anônima das mídias de exercício (DEV-0206, ADR-018), como em produção:
# um objeto pelo nome, sem listar o bucket.
set -eu
umask 077
access_key=${AWS_ACCESS_KEY_ID:?falta AWS_ACCESS_KEY_ID}
secret_key=${AWS_SECRET_ACCESS_KEY:?falta AWS_SECRET_ACCESS_KEY}
printf '{"identities":[{"name":"fithub-dev","credentials":[{"accessKey":"%s","secretKey":"%s"}],"actions":["Admin","Read","Write","List","Tagging"]},{"name":"anonymous","actions":["Read:fithub-exercise-media"]}]}\n' \
  "$access_key" "$secret_key" >/tmp/s3-identities.json
if [ "$(id -u)" = 0 ]; then chown seaweed:seaweed /tmp/s3-identities.json; fi
exec /entrypoint.sh server -s3 -dir=/data -master.telemetry=false -s3.config=/tmp/s3-identities.json
