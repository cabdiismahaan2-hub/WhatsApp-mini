FROM node:22-alpine AS builder
WORKDIR /app

COPY packages/shared ./packages/shared
COPY backend/package.json ./backend/package.json
COPY backend/tsconfig.json ./backend/tsconfig.json
COPY backend/src ./backend/src

WORKDIR /app/backend
RUN npm install --no-audit --no-fund
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app/backend
ENV NODE_ENV=production

COPY --from=builder /app/backend/package.json ./package.json
COPY --from=builder /app/backend/node_modules ./node_modules
COPY --from=builder /app/backend/dist ./dist

EXPOSE 3000
CMD ["node", "dist/backend/src/server.js"]
