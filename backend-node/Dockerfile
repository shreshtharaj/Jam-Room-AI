FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .

# Setup volumes for uploads and certificates
VOLUME ["/app/data/uploads"]

EXPOSE 3001 3444

CMD ["npm", "start"]
