#!/usr/bin/env python3
"""Local stand-in for the Claude Messages API, for the account-switch tests only.

Listens on 127.0.0.1 only. Answers POST /v1/messages with a fixed reply that
names the turn number and how many user messages the request carried, so a
test can prove that a resumed session sent its earlier turns again. Every
request is appended to the log file as one JSON line (path, message count,
user texts). Nothing leaves this machine.

usage: python3 -I stub-api.py <port-file> <log-file>
"""
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT_FILE, LOG_FILE = sys.argv[1], sys.argv[2]
STATE = {"turn": 0}


def user_texts(messages):
    out = []
    for m in messages or []:
        if m.get("role") != "user":
            continue
        c = m.get("content")
        if isinstance(c, str):
            out.append(c)
        elif isinstance(c, list):
            for part in c:
                if isinstance(part, dict) and part.get("type") == "text":
                    out.append(part.get("text", ""))
    return out


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _log(self, entry):
        with open(LOG_FILE, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry) + "\n")

    def do_GET(self):
        self._log({"method": "GET", "path": self.path})
        self.send_response(404)
        self.send_header("content-type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"type":"error","error":{"type":"not_found_error","message":"stub"}}')

    def do_HEAD(self):
        self._log({"method": "HEAD", "path": self.path})
        self.send_response(200)
        self.end_headers()

    def do_POST(self):
        length = int(self.headers.get("content-length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw or b"{}")
        except Exception:
            body = {}
        path = self.path.split("?")[0]
        if path.endswith("/count_tokens"):
            self._log({"method": "POST", "path": path})
            self._json({"input_tokens": 10})
            return
        if not path.endswith("/v1/messages"):
            self._log({"method": "POST", "path": path})
            self.send_response(404)
            self.end_headers()
            return
        msgs = body.get("messages") or []
        texts = user_texts(msgs)
        if texts and "LIMITTURN" in texts[-1]:
            self._log({"method": "POST", "path": path, "limit": True})
            data = json.dumps({"type": "error", "error": {"type": "rate_limit_error",
                               "message": "stub: usage limit reached"}}).encode()
            self.send_response(429)
            self.send_header("content-type", "application/json")
            self.send_header("retry-after", "0")
            self.send_header("anthropic-ratelimit-unified-status", "rejected")
            self.send_header("anthropic-ratelimit-unified-reset", str(int(time.time()) + 3600))
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if texts and "SLOWTURN" in texts[-1]:
            time.sleep(12)  # holds the turn open so a test can see a live writer
        STATE["turn"] += 1
        reply = "STUB-REPLY call=%d user_messages=%d" % (STATE["turn"], len(texts))
        self._log({
            "method": "POST",
            "path": path,
            "call": STATE["turn"],
            "model": body.get("model"),
            "stream": bool(body.get("stream")),
            "message_count": len(msgs),
            "user_texts": [t[:200] for t in texts],
            "has_tools": bool(body.get("tools")),
        })
        model = body.get("model") or "stub-model"
        usage = {"input_tokens": 10, "output_tokens": 5,
                 "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0}
        if body.get("stream"):
            self.send_response(200)
            self.send_header("content-type", "text/event-stream")
            self.send_header("cache-control", "no-cache")
            self.end_headers()
            events = [
                ("message_start", {"type": "message_start", "message": {
                    "id": "msg_stub_%d" % STATE["turn"], "type": "message", "role": "assistant",
                    "model": model, "content": [], "stop_reason": None,
                    "stop_sequence": None, "usage": usage}}),
                ("content_block_start", {"type": "content_block_start", "index": 0,
                                         "content_block": {"type": "text", "text": ""}}),
                ("content_block_delta", {"type": "content_block_delta", "index": 0,
                                         "delta": {"type": "text_delta", "text": reply}}),
                ("content_block_stop", {"type": "content_block_stop", "index": 0}),
                ("message_delta", {"type": "message_delta",
                                   "delta": {"stop_reason": "end_turn", "stop_sequence": None},
                                   "usage": {"output_tokens": 5}}),
                ("message_stop", {"type": "message_stop"}),
            ]
            for name, data in events:
                self.wfile.write(("event: %s\ndata: %s\n\n" % (name, json.dumps(data))).encode())
                self.wfile.flush()
            return
        self._json({"id": "msg_stub_%d" % STATE["turn"], "type": "message", "role": "assistant",
                    "model": model, "content": [{"type": "text", "text": reply}],
                    "stop_reason": "end_turn", "stop_sequence": None, "usage": usage})

    def _json(self, obj):
        data = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
with open(PORT_FILE, "w", encoding="utf-8") as fh:
    fh.write(str(server.server_address[1]))
server.serve_forever()
