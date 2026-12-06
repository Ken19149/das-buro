# Builds the website and the server from the source code in app/. Nothing but
# Docker is needed on the machine. Used by compose.yml through marina.sh.
#
# The public address is built in, so a change to PUBLIC_URL or
# ALLOW_SEARCH_ENGINES needs a new build. (Keys and the email sender are set
# in the website, System.)
# Exact versions, so a rebuild gives the same system. Change on purpose only.
FROM node:24.23.0-trixie-slim AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

FROM base AS build
RUN apt-get update \
 && apt-get install -y --no-install-recommends procps python3 build-essential \
 && rm -rf /var/lib/apt/lists/*
ENV WASP_TELEMETRY_DISABLE=1 NPM_CONFIG_PREFIX=/root/.npm-global \
    PATH=/root/.npm-global/bin:/usr/local/bin:/usr/bin:/bin
# Keep in step with main.wasp.ts.
RUN npm install -g @wasp.sh/wasp-cli@0.26.1
WORKDIR /build/app
COPY app/ ./
ARG PUBLIC_URL MAIL_FROM_ADDRESS MAIL_FROM_NAME ALLOW_SEARCH_ENGINES=false
ENV MAIL_FROM_ADDRESS=$MAIL_FROM_ADDRESS MAIL_FROM_NAME=$MAIL_FROM_NAME \
    ALLOW_SEARCH_ENGINES=$ALLOW_SEARCH_ENGINES
RUN wasp install && wasp build
RUN REACT_APP_API_URL="$PUBLIC_URL/api" npx vite build --logLevel warn
RUN [ "$ALLOW_SEARCH_ENGINES" != "true" ] \
 || printf 'User-agent: *\nDisallow: /admin\nDisallow: /api\n' > .wasp/out/web-app/build/robots.txt
# The server, the same way as in the Dockerfile that Wasp generates.
WORKDIR /build/server
RUN cd ../app/.wasp/out && cp -r src package.json package-lock.json tsconfig*.json /build/server/ \
 && mkdir -p /build/server/.wasp/out && cp -r server sdk types libs db /build/server/.wasp/out/
# chmod: readable for the server's user, whatever the source's permissions were.
RUN npm install && cd .wasp/out/server && npm install \
 && npx prisma generate --schema=../db/schema.prisma && npm run bundle \
 && mkdir -p node_modules \
 && chmod -R a+rX /build/server

FROM base AS server
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /build/server/node_modules ./node_modules
COPY --from=build /build/server/.wasp/out/server/node_modules .wasp/out/server/node_modules
COPY --from=build /build/server/.wasp/out/server/bundle .wasp/out/server/bundle
COPY --from=build /build/server/.wasp/out/server/package.json .wasp/out/server/
COPY --from=build /build/server/.wasp/out/db .wasp/out/db
RUN mkdir -p /app/.wasp/out/server /home/node && chown -R node:node /home/node
WORKDIR /app/.wasp/out/server
USER node
EXPOSE 3001
# Applies new database migrations, then starts.
CMD ["npm", "run", "start-production"]

FROM caddy:2.10.2 AS web
COPY deploy/production/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /build/app/.wasp/out/web-app/build /site
# Files with content hashes in their names are added to a volume that keeps the
# older ones too, so a page opened before an update still works.
CMD ["sh", "-c", "mkdir -p /assets && cp -R /site/assets/. /assets/ && find /assets -type f -mtime +30 ! -newer /site -delete; exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile"]
