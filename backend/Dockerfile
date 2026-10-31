# Build stage
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
COPY src ./src
RUN mvn -B -q -DskipTests package

# Runtime stage with LibreOffice headless and Noto fonts (Latin + Devanagari)
FROM eclipse-temurin:21-jre-jammy
ENV DEBIAN_FRONTEND=noninteractive \
    LIBREOFFICE_PATH=soffice
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libreoffice-writer \
        libreoffice-calc \
        libreoffice-impress \
        fonts-noto-core \
        fontconfig \
    && fc-cache -f \
    && rm -rf /var/lib/apt/lists/*
RUN useradd --create-home --uid 10001 app
WORKDIR /app
COPY --from=build /build/target/tap2print-*.jar /app/app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
