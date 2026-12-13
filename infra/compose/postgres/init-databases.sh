#!/bin/sh
# Cria um usuário e um banco por nome em FITHUB_DATABASES (DEV-0012). Roda na primeira subida, com o volume vazio
# (docker-entrypoint-initdb.d), e também a cada subida, pelo postgres-databases de produção (DEV-0315) e do ambiente
# local (DEV-0338): um serviço novo ganha o banco num volume que já tem dados. Idempotente: o que já existe fica, e só a senha é reaplicada.
# A senha de cada usuário vem de <NOME>_DB_PASSWORD (por exemplo CLIENT_DB_PASSWORD), exigida em
# produção (DEV-0110): cada serviço recebe só a sua. Sem ela, vale FITHUB_DB_PASSWORD, a senha única
# do compose de desenvolvimento.
set -eu

for name in $FITHUB_DATABASES; do
  variable="$(echo "$name" | tr '[:lower:]' '[:upper:]')_DB_PASSWORD"
  password=$(printenv "$variable" || true)
  if [ -z "$password" ]; then
    password=${FITHUB_DB_PASSWORD:?defina $variable ou FITHUB_DB_PASSWORD}
  fi
  # CREATE DATABASE não roda dentro de função nem de bloco DO: o \gexec executa o comando que a consulta devolve,
  # e a consulta só devolve quando o banco ou o usuário ainda não existe.
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
    -v name="$name" -v password="$password" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', :'name') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'name')
\gexec
ALTER ROLE :"name" WITH LOGIN PASSWORD :'password';
SELECT format('CREATE DATABASE %I OWNER %I', :'name', :'name')
  WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'name')
\gexec
REVOKE ALL ON DATABASE :"name" FROM PUBLIC;
SQL
done
