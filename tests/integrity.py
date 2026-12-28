"""Checks Folio before publishing. Nothing to install.

Usage: python3 tests/integrity.py [site folder]     (the current folder by default)

Confirms that:
  1. the version is the same in index.html and sw.js;
  2. there is only one executable script, inline, and the CSP hash is its own;
  3. the CSP is exactly the one expected in CSP (to change it, change it here too, on purpose);
  4. every app resource exists and is in the SHELL list (works offline).
"""
import base64
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys

CSP = {
    "default-src": "'none'",
    "script-src": "'{hash}'",
    "style-src": "'unsafe-inline'",
    "img-src": "'self' data: blob:",
    "font-src": "'self'",
    "manifest-src": "'self'",
    "worker-src": "'self'",
    "connect-src": "'self'",
    "base-uri": "'none'",
    "form-action": "'none'",
    "object-src": "'none'",
    "require-trusted-types-for": "'script'",
    "trusted-types": "folio-sw",
}
CONFIG = {"type": "application/json", "id": "folio-config"}


class Page(HTMLParser):
    """Collects the scripts and the CSP policies, in the order they appear."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.scripts, self.csp, self.inside = [], [], False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script":
            self.scripts.append([attrs, ""])
            self.inside = True
        elif tag == "meta" and (attrs.get("http-equiv") or "").lower() == "content-security-policy":
            self.csp.append((attrs.get("content") or "", len(self.scripts)))

    def handle_endtag(self, tag):
        if tag == "script":
            self.inside = False

    def handle_data(self, data):
        if self.inside:
            self.scripts[-1][1] += data


def check(root):
    errors = []
    html = (root / "index.html").read_bytes().decode("utf-8")
    sw = (root / "sw.js").read_bytes().decode("utf-8")

    # 1. Version
    v_html = re.findall(r"^const APP_VERSION = '(\d+(?:\.\d+)*)';", html, re.M)
    v_sw = re.findall(r"^const VERSION = 'folio-v(\d+(?:\.\d+)*)';", sw, re.M)
    if len(v_html) != 1 or v_html != v_sw:
        errors.append(f"Versions differ or are missing: index.html {v_html}, sw.js {v_sw}")

    # 2. Scripts
    page = Page()
    page.feed(html.replace("\r\n", "\n"))            # the browser computes the hash with \n
    page.close()
    code = [text for attrs, text in page.scripts if not attrs]
    others = [attrs for attrs, _ in page.scripts if attrs]
    if len(code) != 1 or others != [CONFIG]:
        errors.append(f"Unexpected scripts in index.html: {len(code)} inline and {others}")
    sha = ""
    if code:
        sha = "sha256-" + base64.b64encode(hashlib.sha256(code[0].encode()).digest()).decode()

    # 3. CSP
    if len(page.csp) != 1 or page.csp[0][1] != 0:
        errors.append("There must be exactly one CSP, before every script")
    else:
        parts = [p.split(None, 1) for p in page.csp[0][0].split(";") if p.strip()]
        current = {p[0]: (p[1].strip() if len(p) > 1 else "") for p in parts}
        if len(current) != len(parts):
            errors.append("The CSP has repeated directives")
        for name in sorted(CSP.keys() | current.keys()):
            expected = CSP.get(name, "(should not exist)").replace("{hash}", sha)
            if current.get(name) != expected:
                errors.append(f"CSP, {name}: found {current.get(name, '(missing)')}, expected {expected}")

    # 4. Resources needed offline
    block = re.search(r"const SHELL = \[(.*?)\];", sw, re.S)
    shell = re.findall(r"'\./([^']*)'", block[1]) if block else []
    if len(set(shell)) != len(shell):
        errors.append("The SHELL list has duplicates")
    manifest = json.loads((root / "manifest.json").read_bytes())
    needed = {"", "index.html", "manifest.json"}
    needed |= set(re.findall(r"url\([\"']?(fonts/[^)\"']+)", html))
    needed |= {f"fonts/{f.name}" for f in (root / "fonts").glob("*.woff*")}
    needed |= {i["src"].removeprefix("./") for i in manifest["icons"]}
    for name in sorted(needed - set(shell)):
        errors.append(f"Missing from the SHELL list in sw.js: ./{name}")
    for name in sorted((needed | set(shell)) - {""}):
        if not (root / name).is_file():
            errors.append(f"Missing file: {name}")
    return errors, v_html


if __name__ == "__main__":
    errors, version = check(Path(sys.argv[1] if len(sys.argv) > 1 else "."))
    if errors:
        print("DO NOT PUBLISH:")
        for e in errors:
            print(" -", e)
        sys.exit(1)
    print(f"All good: Folio {version[0]}")
