#!/usr/bin/env python3
"""Génère og-preview.png (1200x630) : capture de la vue Semaine pour Discord/Slack/X."""

import functools
import http.server
import socketserver
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "og-preview.png"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def main() -> None:
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            context = browser.new_context(
                viewport={"width": 1200, "height": 630},
                color_scheme="dark",
                device_scale_factor=1,
            )
            page = context.new_page()
            page.goto(f"http://127.0.0.1:{port}/", wait_until="networkidle", timeout=30000)
            # Laisser le temps aux affiches de charger si présentes
            page.wait_for_selector(".week-grid", timeout=15000)
            time.sleep(0.8)
            page.screenshot(path=str(OUT), full_page=False)
            browser.close()
        print(f"OK — {OUT} généré ({OUT.stat().st_size} octets)")
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    main()
