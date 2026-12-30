FROM node:22-alpine

WORKDIR /app

COPY macros-tracker-server/package.json macros-tracker-server/package-lock.json* ./
RUN npm ci --omit=dev

COPY macros-tracker-server/server.js ./
COPY macros-tracker-server/seed-data.js ./
COPY macros-tracker-server/views/ ./views/
COPY macros-tracker-server/lib/ ./lib/
COPY macros-tracker-server/emails/ ./emails/
COPY macros-tracker-server/notifications/ ./notifications/
COPY macros-tracker-server/jobs/ ./jobs/
COPY macros-tracker-server/analytics/ ./analytics/
COPY www-web/ ./www/

EXPOSE 2727

CMD ["node", "server.js"]
