FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --chown=node:node . .
RUN mkdir -p .data && chown node .data
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node","server.js"]
