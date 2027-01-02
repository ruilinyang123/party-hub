FROM node:20-alpine

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY server.js games-engine.js extra-games-engine.js wits-questions.json ./

ENV NODE_ENV=production
ENV PORT=3020
ENV DATA_DIR=/app/data

RUN mkdir -p /app/data

EXPOSE 3020

CMD ["node", "server.js"]
