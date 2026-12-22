# Build the standalone bundle first on your dev/CI machine:
#   vp run build:relay
# Then build this minimal Alpine image (~50 MB, zero node_modules):
#   docker build -f deploy/relay/Dockerfile -t nagic-relay deploy/relay/dist
FROM node:22-alpine

WORKDIR /app
COPY . /app/

RUN mkdir -p /data && chown -R node:node /app /data

USER node

ENV NAGIC_RELAY_HOST=0.0.0.0 \
    NAGIC_RELAY_PORT=8787 \
    NAGIC_RELAY_DATA_DIR=/data

EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8787/relay/health >/dev/null || exit 1

ENTRYPOINT ["node", "/app/nagic-relay.mjs"]
