# Stage 1: Build Vue 3 + Vite 1 + node-sass frontend (Node 14 has prebuilt node-sass@5 binaries)
FROM node:14-alpine AS frontend-builder

WORKDIR /app/werewolf-frontend
COPY werewolf-frontend/package*.json ./
RUN npm install --no-audit --no-fund
COPY werewolf-frontend ./
RUN npm run build

# Stage 2: Build Koa + TypeScript backend
FROM node:18-alpine AS backend-builder

WORKDIR /app
COPY werewolf-frontend/shared ./werewolf-frontend/shared
COPY werewolf-backend/package*.json ./werewolf-backend/
WORKDIR /app/werewolf-backend
RUN npm install --no-audit --no-fund
COPY werewolf-backend ./
RUN npm run build && npm prune --production

# Stage 3: Minimal runtime image
FROM node:18-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3011
ENV FRONTEND_DIST=/app/frontend-dist

COPY --from=backend-builder /app/werewolf-backend/node_modules ./werewolf-backend/node_modules
COPY --from=backend-builder /app/werewolf-backend/dist ./werewolf-backend/dist
COPY --from=backend-builder /app/werewolf-backend/package.json ./werewolf-backend/package.json
COPY --from=frontend-builder /app/werewolf-frontend/dist ./frontend-dist

EXPOSE 3011

CMD ["node", "werewolf-backend/dist/werewolf-backend/src/index.js"]
