# White-Label Gym SaaS — Production Container (Node.js built-in SQLite, zero npm install required)
FROM node:22-alpine

WORKDIR /app
COPY package.json server.js white-label.config.json ./
COPY backend ./backend
COPY public ./public
COPY scripts ./scripts

RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=5000
ENV XTREME_DB_PATH=/app/data/xtreme.sqlite

EXPOSE 5000
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://localhost:5000/api/health || exit 1

CMD ["node", "server.js"]
