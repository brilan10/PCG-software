FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    git \
    ca-certificates \
    fonts-dejavu-core \
    fonts-liberation \
    fontconfig \
 && fc-cache -f \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev

COPY worker.mjs ./
COPY motor ./motor

RUN mkdir -p /app/clientes /app/repos

CMD ["node", "worker.mjs"]
