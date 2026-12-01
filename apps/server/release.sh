#!/bin/sh
# Container start (apps/server/Dockerfile, docs/deploy.md):
#   1. apply database migrations;
#   2. store any new weekly buildings and keep four weeks scheduled (refuses, and so stops the
#      deploy, if a stored building version changed: bump "version" in its map instead);
#      FIRST_WEEK=YYYY-MM-DD (a Monday) sets week 1 when nothing is scheduled yet;
#   3. start the API (exec, so it receives the platform's stop signal directly).
set -e
cd /app

# Say which required settings this container can see (names only, never values), so a missing or
# unresolved variable is obvious in the deploy log instead of a crash loop.
missing=""
for name in DATABASE_URL JWT_SECRET APP_URL CLIENT_ORIGINS RESEND_API_KEY MAIL_FROM; do
  eval "value=\${$name:-}"
  case "$value" in
    "") echo "release: $name is NOT set"; missing="$missing $name" ;;
    *'${{'*) echo "release: $name is an unresolved reference ($value)"; missing="$missing $name" ;;
    *) echo "release: $name is set" ;;
  esac
done
if [ -n "$missing" ]; then
  echo "release: stopping: set$missing on THIS service (Variables tab), then apply/deploy the change."
  echo "release: DATABASE_URL should be a reference to the Postgres service: \${{Postgres.DATABASE_URL}}"
  exit 1
fi

echo "release: migrations"
node --disable-warning=ExperimentalWarning --import ./tools/ts-register.mjs apps/server/src/db/migrate.ts

echo "release: buildings and schedule"
cd /app/tools
if [ -n "$FIRST_WEEK" ]; then
  node --disable-warning=ExperimentalWarning --import ./ts-register.mjs seed-db.ts --from "$FIRST_WEEK"
else
  node --disable-warning=ExperimentalWarning --import ./ts-register.mjs seed-db.ts
fi

echo "release: starting the API"
cd /app/apps/server
exec node --disable-warning=ExperimentalWarning --import ../../tools/ts-register.mjs src/main.ts
