# The ONE JOB API (docs/deploy.md). Built from the repo root (railway.json points here):
#   docker build -f apps/server/Dockerfile -t one-job-api .
# Each start runs apps/server/release.sh: migrations, then new buildings and the schedule, then the
# server. Node strips the TypeScript itself; tools/ts-register.mjs only resolves extensionless imports.
FROM node:24-slim

WORKDIR /app
RUN npm install -g pnpm@12.23.0

COPY . .
# The server and the tools package (the seed script reads content/buildings) and what they import.
RUN pnpm install --frozen-lockfile --filter "@one-job/server..." --filter "@one-job/tools..."

ENV NODE_ENV=production
ENV HOST=0.0.0.0
EXPOSE 8787
CMD ["sh", "apps/server/release.sh"]
