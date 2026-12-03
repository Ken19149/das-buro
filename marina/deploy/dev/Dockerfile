# Toolchain for the dev server (see ../../docker-compose.yml). The code itself
# is bind-mounted from app/, so edits hot-reload and no rebuild is needed.
# Keep the Node and Wasp versions in step with the host and main.wasp.ts.
FROM node:24-trixie-slim
# openssl: Prisma. procps: Wasp's file watcher/restarts.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates procps \
 && rm -rf /var/lib/apt/lists/*
USER node
# In the node user's own folder: Wasp installs extra packages next to its CLI.
ENV NPM_CONFIG_PREFIX=/home/node/.npm-global PATH=/home/node/.npm-global/bin:$PATH
RUN npm install -g @wasp.sh/wasp-cli@0.26.1 && wasp version
WORKDIR /marina/app
