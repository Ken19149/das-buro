FROM postgres:18.7
RUN apt-get update && apt-get install -y --no-install-recommends rclone ca-certificates openssl tzdata python3 \
 && rm -rf /var/lib/apt/lists/*
COPY backup.sh /usr/local/bin/marina-backup
COPY service.py /usr/local/bin/marina-backup-service
RUN chmod +x /usr/local/bin/marina-backup /usr/local/bin/marina-backup-service
ENTRYPOINT []
CMD ["marina-backup", "loop"]
