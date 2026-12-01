FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY server ./server
COPY public ./public

RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=18090
ENV DATA_DIR=/app/data

EXPOSE 18090

CMD ["node", "server/index.js"]
