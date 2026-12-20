# Una sola imagen para los tres microservicios del back (sites-api, search-api y
# crawler-worker): comparten código y modelos, pero cada contenedor arranca un
# punto de entrada distinto (ver "command" en docker-compose.yml).
FROM node:22-alpine
WORKDIR /app

# Dependencias (se cachea mientras no cambie package.json)
COPY package*.json ./
RUN npm ci --legacy-peer-deps

# Código fuente y compilación de Nest
COPY . .
RUN npm run build && npm prune --omit=dev --legacy-peer-deps

ENV NODE_ENV=production
EXPOSE 3000

# Por defecto, el modo "todo en uno"; docker-compose indica qué servicio levantar
CMD ["node", "dist/main.js"]
