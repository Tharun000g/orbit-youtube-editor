FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts && chmod +x node_modules/@ffmpeg-installer/*/ffmpeg
COPY . .
RUN node prepare.mjs && npm run build && node --input-type=module -e "import {ensureImporter} from './server/importer.mjs';await ensureImporter()" && chown -R node:node /app/.models
USER node
EXPOSE 8080
CMD ["node","server/host.mjs"]
