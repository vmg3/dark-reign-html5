#!/usr/bin/env python3
"""
Dark Reign command-net relay — serves the game's src/ directory AND a tiny
in-game chat channel (Parker's idea: talk inside the game).

  GET  /comms?since=N   -> {"msgs":[{i,n,t}...], "last":id}
  POST /comms           -> JSON body {"name": "...", "text": "..."} -> {"ok":true,"id":N}

Messages are held in memory (last 200). CORS wide open (LAN game net).
Usage: python3 dr-relay.py [port] [docroot]
"""
import json, sys, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

DOCS = sys.argv[2] if len(sys.argv) > 2 else "src"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8423

_lock = threading.Lock()
_msgs = []   # [{"i": id, "n": name, "t": text}]
_next_id = [1]

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=DOCS, **kw)

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()

    def end_headers(self):
        self._cors()
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/comms":
            since = int(parse_qs(url.query).get("since", ["0"])[0])
            with _lock:
                out = [m for m in _msgs if m["i"] > since]
                last = _msgs[-1]["i"] if _msgs else 0
            body = json.dumps({"msgs": out, "last": last}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()

    def do_POST(self):
        url = urlparse(self.path)
        if url.path != "/comms":
            self.send_error(404); return
        length = int(self.headers.get("Content-Length", 0))
        try:
            data = json.loads(self.rfile.read(length) or b"{}")
            name = str(data.get("name", "?"))[:24]
            text = str(data.get("text", "")).replace("\n", " ")[:240]
        except Exception:
            self.send_error(400); return
        with _lock:
            msg = {"i": _next_id[0], "n": name, "t": text}
            _next_id[0] += 1
            _msgs.append(msg)
            del _msgs[:-200]
            mid = msg["i"]
        body = json.dumps({"ok": True, "id": mid}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

if __name__ == "__main__":
    print(f"Dark Reign relay on http://127.0.0.1:{PORT} (docs: {DOCS})")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
