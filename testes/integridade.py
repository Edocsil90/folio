"""Verifica o Folio antes de publicar. Não precisa de instalar nada.

Uso: python3 testes/integridade.py [pasta do site]     (por omissão, a pasta atual)

Confirma que:
  1. a versão é a mesma em index.html e sw.js;
  2. só existe um script executável, dentro da página, e o hash na CSP é o dele;
  3. a CSP é exatamente a prevista em CSP (para a mudar, muda-a também aqui, de propósito);
  4. todos os recursos da app existem e estão na lista SHELL (funcionam sem internet).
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


class Pagina(HTMLParser):
    """Recolhe os scripts e as políticas CSP, pela ordem em que aparecem."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.scripts, self.csp, self.dentro = [], [], False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script":
            self.scripts.append([attrs, ""])
            self.dentro = True
        elif tag == "meta" and (attrs.get("http-equiv") or "").lower() == "content-security-policy":
            self.csp.append((attrs.get("content") or "", len(self.scripts)))

    def handle_endtag(self, tag):
        if tag == "script":
            self.dentro = False

    def handle_data(self, data):
        if self.dentro:
            self.scripts[-1][1] += data


def verificar(raiz):
    erros = []
    html = (raiz / "index.html").read_bytes().decode("utf-8")
    sw = (raiz / "sw.js").read_bytes().decode("utf-8")

    # 1. Versão
    v_html = re.findall(r"^const APP_VERSION = '(\d+(?:\.\d+)*)';", html, re.M)
    v_sw = re.findall(r"^const VERSION = 'folio-v(\d+(?:\.\d+)*)';", sw, re.M)
    if len(v_html) != 1 or v_html != v_sw:
        erros.append(f"Versões diferentes ou em falta: index.html {v_html}, sw.js {v_sw}")

    # 2. Scripts
    pagina = Pagina()
    pagina.feed(html.replace("\r\n", "\n"))          # o navegador calcula o hash com \n
    pagina.close()
    codigo = [texto for attrs, texto in pagina.scripts if not attrs]
    outros = [attrs for attrs, _ in pagina.scripts if attrs]
    if len(codigo) != 1 or outros != [CONFIG]:
        erros.append(f"Scripts inesperados no index.html: {len(codigo)} na página e {outros}")
    sha = ""
    if codigo:
        sha = "sha256-" + base64.b64encode(hashlib.sha256(codigo[0].encode()).digest()).decode()

    # 3. CSP
    if len(pagina.csp) != 1 or pagina.csp[0][1] != 0:
        erros.append("Tem de haver uma só CSP, antes de todos os scripts")
    else:
        partes = [p.split(None, 1) for p in pagina.csp[0][0].split(";") if p.strip()]
        atual = {p[0]: (p[1].strip() if len(p) > 1 else "") for p in partes}
        if len(atual) != len(partes):
            erros.append("A CSP tem diretivas repetidas")
        for nome in sorted(CSP.keys() | atual.keys()):
            certo = CSP.get(nome, "(não devia existir)").replace("{hash}", sha)
            if atual.get(nome) != certo:
                erros.append(f"CSP, {nome}: está {atual.get(nome, '(em falta)')} e devia estar {certo}")

    # 4. Recursos para funcionar sem internet
    bloco = re.search(r"const SHELL = \[(.*?)\];", sw, re.S)
    shell = re.findall(r"'\./([^']*)'", bloco[1]) if bloco else []
    if len(set(shell)) != len(shell):
        erros.append("A lista SHELL tem repetidos")
    manifesto = json.loads((raiz / "manifest.json").read_bytes())
    precisos = {"", "index.html", "manifest.json"}
    precisos |= set(re.findall(r"url\([\"']?(fonts/[^)\"']+)", html))
    precisos |= {f"fonts/{f.name}" for f in (raiz / "fonts").glob("*.woff*")}
    precisos |= {i["src"].removeprefix("./") for i in manifesto["icons"]}
    for nome in sorted(precisos - set(shell)):
        erros.append(f"Falta na lista SHELL do sw.js: ./{nome}")
    for nome in sorted((precisos | set(shell)) - {""}):
        if not (raiz / nome).is_file():
            erros.append(f"Ficheiro em falta: {nome}")
    return erros, v_html


if __name__ == "__main__":
    erros, versao = verificar(Path(sys.argv[1] if len(sys.argv) > 1 else "."))
    if erros:
        print("NÃO PUBLICAR:")
        for e in erros:
            print(" -", e)
        sys.exit(1)
    print(f"Tudo certo: Folio {versao[0]}")
