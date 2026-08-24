ARG POSTIZ_UPSTREAM_IMAGE=ghcr.io/gitroomhq/postiz-app:v2.22.1
FROM ${POSTIZ_UPSTREAM_IMAGE}

LABEL org.opencontainers.image.title="1122-branded Postiz"
LABEL org.opencontainers.image.description="Pinned upstream Postiz with a minimal 1122 visual-brand overlay"
LABEL org.opencontainers.image.licenses="AGPL-3.0"

COPY docker/postiz/assets/1122-logo.svg /app/apps/frontend/public/logo.svg
COPY docker/postiz/assets/1122-logo.svg /app/apps/frontend/public/logo-text.svg
COPY docker/postiz/assets/1122-logo.svg /app/apps/frontend/public/1122-logo.svg
COPY brand/logos/primary.png /app/apps/frontend/public/1122-logo.png
COPY brand/logos/primary.png /app/apps/frontend/public/favicon.png
COPY docker/postiz/1122-theme.css /tmp/1122-theme.css
COPY docker/postiz/apply-oauth-diagnostics.mjs /tmp/apply-oauth-diagnostics.mjs

RUN node /tmp/apply-oauth-diagnostics.mjs && \
    rm /tmp/apply-oauth-diagnostics.mjs

RUN set -eu; \
    stylesheets="$(find /app/apps/frontend/.next/static -type f -name '*.css')"; \
    test -n "$stylesheets"; \
    for stylesheet in $stylesheets; do \
      sed -i '1i @import url("https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&family=Inter:wght@400;500;700&family=JetBrains+Mono:wght@400;500&display=swap");' "$stylesheet"; \
      sed -i '$r /tmp/1122-theme.css' "$stylesheet"; \
    done; \
    grep -Rqs -- '--1122-theme: branded' /app/apps/frontend/.next/static; \
    rm /tmp/1122-theme.css
