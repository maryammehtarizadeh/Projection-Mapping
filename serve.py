#!/usr/bin/env python3
"""Tiny static file server for the projection app, with browser caching DISABLED.

Why: the default servers let the browser cache the HTML/JS/CSS, so after you edit
a file a plain refresh can keep showing the OLD version. Sending no-cache headers
means every refresh always loads the latest files.

Usage:  py -3 serve.py [port]   (port defaults to 8000)
"""
import http.server
import socketserver
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()


socketserver.TCPServer.allow_reuse_address = True

with socketserver.TCPServer(("", PORT), NoCacheHandler) as httpd:
    print(f"Serving http://localhost:{PORT}  (caching disabled)")
    print("Keep this window open. Press Ctrl+C to stop.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
