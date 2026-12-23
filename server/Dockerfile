FROM golang:1.26.9-alpine AS build
WORKDIR /src
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
RUN CGO_ENABLED=0 go build -trimpath -o /out/design-api .
FROM alpine:3.23
RUN apk add --no-cache ca-certificates && adduser -D -u 10001 design
WORKDIR /app
COPY --from=build /out/design-api /app/design-api
COPY server/etc/design-api.yaml /app/etc/design-api.yaml
RUN sed -i 's/Host: 127.0.0.1/Host: 0.0.0.0/' /app/etc/design-api.yaml
USER design
EXPOSE 8888
ENTRYPOINT ["/app/design-api", "-f", "/app/etc/design-api.yaml"]
