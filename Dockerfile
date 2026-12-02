FROM node:22-alpine AS frontend-builder
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
COPY backend/internal/catalog/games.json /src/backend/internal/catalog/games.json
RUN npm run test && npm run build

FROM golang:1.23-alpine AS backend-builder
RUN apk add --no-cache gcc musl-dev
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN go test -race -timeout 5m ./...
RUN CGO_ENABLED=0 go build -trimpath -o /out/server ./cmd

FROM alpine:3.20 AS app
RUN apk add --no-cache ca-certificates && adduser -D -u 10001 app
WORKDIR /app
COPY --from=backend-builder /out/server ./server
COPY --from=frontend-builder /src/frontend/dist ./static
USER app
ENV ENV=production PORT=8082
EXPOSE 8082
CMD ["./server"]
