FROM node:20-alpine

WORKDIR /app

COPY package.json ./
RUN apk add --no-cache git python3 make g++ && npm install --omit=dev

COPY index.js ./

VOLUME ["/app/auth_info"]

CMD ["node", "index.js"]
