FROM node:24-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --chown=node:node src/ ./src/

USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
