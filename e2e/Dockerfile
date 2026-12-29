# Executor dos testes de interface: só ferramentas. Os testes entram por volume, em scripts/check-e2e.sh.
FROM node:22-alpine

# O Chromium do Alpine atende ao Playwright: os navegadores do npm não rodam aqui (musl)
RUN apk add --no-cache chromium ttf-dejavu
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    CHROMIUM_PATH=/usr/bin/chromium-browser

WORKDIR /e2e
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

CMD ["npx", "playwright", "test"]
