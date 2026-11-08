# camwatch: camera event pipeline v1
FROM python:3.12.16-slim-trixie

ARG GO2RTC_VERSION=v1.9.15
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates curl tzdata \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL --retry 5 --retry-all-errors -o /usr/local/bin/go2rtc \
      "https://github.com/AlexxIT/go2rtc/releases/download/${GO2RTC_VERSION}/go2rtc_linux_amd64" \
 && chmod +x /usr/local/bin/go2rtc

WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
RUN pip install --no-cache-dir . && useradd --system --uid 10001 --home-dir /data camwatch \
 && mkdir -p /data && chown camwatch /data

USER camwatch
VOLUME ["/data"]
EXPOSE 8080
ENTRYPOINT ["python", "-m", "camwatch"]
CMD ["run", "-c", "/config/config.yaml"]
