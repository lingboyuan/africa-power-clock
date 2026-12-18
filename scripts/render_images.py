"""Render public/social-preview.png. Run only when the design changes.

    npm ci && pip install playwright && python scripts/render_images.py
"""

from __future__ import annotations

import os
import re

from playwright.sync_api import sync_playwright

from common import ROOT


def main() -> None:
    source = (ROOT / "src" / "lib" / "logo.ts").read_text(encoding="utf-8")
    paths = dict(re.findall(r"(AFRICA_PATH|BOLT_PATH) =\s*'([^']+)'", source))
    ticks = re.findall(r"'(M[^']+L[^']+)'", source.split("TICKS")[1])
    svg = (
        '<circle cx="32" cy="32" r="30.8" fill="none" stroke="#faf9f6" stroke-width="1"/>'
        + "".join(f'<path d="{t}" stroke="#faf9f6" stroke-width="1"/>' for t in ticks)
        + f'<path d="{paths["AFRICA_PATH"]}" fill="#faf9f6"/>'
        + f'<path d="{paths["BOLT_PATH"]}" fill="#e9a300" stroke="#121212" stroke-width="1.4" stroke-linejoin="round" paint-order="stroke"/>'
    )
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
        page = browser.new_page(viewport={"width": 1200, "height": 630})
        page.goto((ROOT / "docs" / "assets" / "social-preview.html").as_uri())
        page.evaluate("svg => document.getElementById('logo').innerHTML = svg", svg)
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(300)
        page.screenshot(path=str(ROOT / "public" / "social-preview.png"))
        browser.close()


if __name__ == "__main__":
    main()
