#!/usr/bin/env python3
"""Backups for the website's System page.

A small HTTP service on the internal Docker network only (no port is
published). The booking server calls it with BACKUP_TOKEN. The work itself
is done by marina-backup (backup.sh), the same script that makes the nightly
backups and that marina.sh uses.

  GET  /status            backups in /backups, offsite status, busy or not
  POST /backup            a backup now
  GET  /download?name=N   one backup file
  POST /upload            a backup file from another server (body = the file)
  POST /restore?name=N    replace all data with backup N (backs up first)
"""
import hmac
import json
import os
import re
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

DIR = "/backups"
TOKEN = os.environ.get("BACKUP_TOKEN", "")
NAME = re.compile(r"^marina-[A-Za-z0-9_.-]+\.dump$")
MAX_UPLOAD = 2 * 1024**3
lock = threading.Lock()  # one backup / upload / restore at a time


def stamp():
    return time.strftime("%Y-%m-%d-%H%M%S")


def listing():
    out = []
    for n in os.listdir(DIR):
        if NAME.match(n):
            st = os.stat(os.path.join(DIR, n))
            out.append({"name": n, "size": st.st_size, "time": int(st.st_mtime * 1000)})
    out.sort(key=lambda b: b["time"], reverse=True)
    return out


def run(*args):
    p = subprocess.run(args, capture_output=True, text=True)
    return p.returncode, (p.stdout + p.stderr).strip()[-2000:]


class Handler(BaseHTTPRequestHandler):
    # Node's fetch (undici) can crash the server on an HTTP/1.0 response that
    # ends by closing the socket. Every response here has a Content-Length.
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        print("backup-service:", fmt % args, flush=True)

    def send(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def authorised(self):
        given = self.headers.get("Authorization", "")
        if TOKEN and hmac.compare_digest(given, f"Bearer {TOKEN}"):
            return True
        self.send(401, {"error": "unauthorised"})
        return False

    def name_arg(self):
        name = parse_qs(urlparse(self.path).query).get("name", [""])[0]
        if NAME.match(name) and os.path.isfile(os.path.join(DIR, name)):
            return name
        self.send(404, {"error": "not_found"})
        return None

    def do_GET(self):
        if not self.authorised():
            return
        route = urlparse(self.path).path
        if route == "/status":
            ok_file = os.path.join(DIR, ".offsite-ok")
            self.send(200, {
                "backups": listing(),
                "busy": lock.locked(),
                "offsite": bool(os.environ.get("OFFSITE_BUCKET")),
                "offsiteOk": int(os.stat(ok_file).st_mtime * 1000) if os.path.exists(ok_file) else None,
                "keepDays": int(os.environ.get("BACKUP_KEEP_DAYS", "30")),
            })
        elif route == "/download":
            name = self.name_arg()
            if not name:
                return
            path = os.path.join(DIR, name)
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(os.path.getsize(path)))
            self.end_headers()
            with open(path, "rb") as f:
                while chunk := f.read(1024 * 1024):
                    self.wfile.write(chunk)
        else:
            self.send(404, {"error": "not_found"})

    def do_POST(self):
        if not self.authorised():
            return
        route = urlparse(self.path).path
        if not lock.acquire(blocking=False):
            self.send(409, {"error": "busy"})
            return
        try:
            if route == "/backup":
                name = f"marina-manuel-{stamp()}.dump"
                code, out = run("marina-backup", name)
                self.send(200 if code == 0 else 500, {"name": name, "log": out})
            elif route == "/upload":
                self.upload()
            elif route == "/restore":
                name = self.name_arg()
                if name:
                    code, out = run("marina-backup", "restore", name)
                    # Exit 3: the backup is from a newer version of the system.
                    status = {0: 200, 3: 409}.get(code, 500)
                    safety = re.search(r"Backup: (marina-foer-gendan-\S+\.dump)", out)
                    self.send(status, {
                        "error": None if code == 0 else ("newer" if code == 3 else "failed"),
                        "safety": safety.group(1) if safety else None,
                        "log": out,
                    })
            else:
                self.send(404, {"error": "not_found"})
        finally:
            lock.release()

    def upload(self):
        length = int(self.headers.get("Content-Length", "0"))
        if not 0 < length <= MAX_UPLOAD:
            self.send(413, {"error": "size"})
            return
        name = f"marina-uploadet-{stamp()}.dump"
        tmp = os.path.join(DIR, f".{name}.tmp")
        try:
            with open(tmp, "wb") as f:
                left = length
                while left:
                    chunk = self.rfile.read(min(left, 1024 * 1024))
                    if not chunk:
                        raise IOError("upload cut off")
                    f.write(chunk)
                    left -= len(chunk)
            code, _ = run("pg_restore", "--list", tmp)
            if code != 0:
                self.send(400, {"error": "not_a_backup"})
                return
            os.rename(tmp, os.path.join(DIR, name))
            st = os.stat(DIR)
            os.chown(os.path.join(DIR, name), st.st_uid, st.st_gid)
            self.send(200, {"name": name})
        finally:
            if os.path.exists(tmp):
                os.remove(tmp)


if __name__ == "__main__":
    if not TOKEN:
        print("backup-service: BACKUP_TOKEN is empty, the service is off", flush=True)
    else:
        ThreadingHTTPServer(("0.0.0.0", 8099), Handler).serve_forever()
