# Folio — Álbuns de Viagem

Álbuns de fotografias de viagem para o telemóvel, com o aspeto de um livro de mesa: capas elegantes, margens largas, legendas e datas. As fotografias ficam guardadas **só no telemóvel**.

**Abrir a app:** https://edocsil90.github.io/folio/

## O que faz

- **Álbum automático:** escolhes o estilo e as fotografias, e o Folio monta o álbum sozinho (título pelas datas, capa, contracapa e páginas pela ordem das fotografias). No fim abre o livro em 3D.
- **Álbuns** com capa personalizável: título, subtítulo, datas, cor, fotografia ou ilustração, em estilo **clássico** ou com **título grande**. O título pode ficar à esquerda, ao centro ou à direita, em três tamanhos, e as datas aparecem completas, só com o mês e o ano, só com o ano, ou não aparecem.
- **Fotografia da capa** do álbum ou diretamente da galeria (só para a capa), com posição e zoom à escolha.
- **Contracapa** com texto e até 4 fotografias, do álbum ou da galeria.
- **Importação da galeria** de várias fotografias de uma vez, com compressão automática.
- **Layouts de página:** Destaque, Inteira, Duas fotos, Grelha, Página dupla, Frase e foto, e Texto, com cor de fundo à escolha. Cada página guarda as suas fotografias: escolhes quais vão para cada página (do álbum ou da galeria) e, ao mover uma página, as fotografias vão com ela.
- **Guardar automático:** tudo o que mudas fica guardado logo, sem botão Guardar.
- **Páginas com margens ou de ponta a ponta:** no estilo ponta a ponta, as fotografias ocupam a página toda, até ao corte.
- **Letras:** nove tipos de letra (Clássica, Garamond, Editorial, Moderna, Cartaz, Manuscrita, Elegante, Minimal e Caligrafia) e três tamanhos de texto, por álbum. As letras vêm com a app, por isso o PDF sai igual em qualquer aparelho.
- **Enquadramento e zoom:** em cada fotografia escolhes o ponto que tem de ficar à vista quando a página a corta, e podes aproximar ou afastar. Afastar mostra mais da fotografia, mesmo que apareçam margens numa página de ponta a ponta (a app avisa). Nas fotografias altas (telemóvel na vertical, 16:9, 20:9) o corte automático fica um pouco acima do centro.
- **Legendas:** um ecrã para escrever legendas só nas fotografias que escolheres, e mostrar ou esconder as datas.
- **Páginas de texto** com antetítulo, título, texto e ilustrações originais. O texto pode ficar em 9 posições da página e ter outro tamanho.
- **Números de página** visíveis ou escondidos.
- **Organizador** em páginas duplas, para ver o livro como vai ficar, com a pré-visualização de cada página como sai impressa.
- **Trocar fotografia** com outra do álbum, ou por uma nova da galeria.
- **Livro 3D** para folhear o álbum: frente, lombada, perfil e contracapa.
- **Imprimir para gráfica:** gera dois PDF, o miolo e a capa completa (contracapa, lombada e capa), com sangria. Formatos 20×20, 19×27, 27×19 e 27×27 cm; encadernação de abertura plana, tradicional ou capa mole.
- **Partilha entre telemóveis** num único ficheiro `.zip`, sem passar por nenhuma nuvem. O ficheiro pode ser **protegido com palavra-passe** (opcional).
- **Palavra-passe (opcional):** cifra os álbuns, as legendas e as fotografias neste aparelho. A app bloqueia-se sozinha ao fim de 5 minutos em segundo plano, e há também **Bloquear agora** no menu.
- **Funciona sem internet** depois da primeira visita.
- **Aviso de atualização:** quando há uma versão nova, aparece “Há uma versão nova do Folio” com o botão **Atualizar**. Também podes procurar em **Privacidade e armazenamento → Procurar atualizações**.

## Fotografias de telemóveis diferentes

As fotografias guardam a proporção original (4:3, 16:9, 20:9…). São reduzidas para cerca de 7,7 megapíxeis: uma 4:3 fica com 3200 × 2400 e uma 20:9 com cerca de 1860 × 4130, o que chega para imprimir uma página inteira até 20 × 20 cm. Nos layouts Destaque e Duas fotos (com margens) a fotografia aparece inteira; nas páginas inteiras, de ponta a ponta, na grelha e na capa é cortada para encher o espaço, e o enquadramento decide o que fica à vista. Fotografias HEIC/HEIF não abrem no Chrome: no telemóvel, escolhe JPEG nas definições da câmara.

## Privacidade

- As fotografias **nunca** são enviadas para o GitHub, servidores externos ou nuvem. Ficam no armazenamento local do telemóvel (IndexedDB).
- Ao importar, cada fotografia é redesenhada num `<canvas>`. Isto **remove os metadados** (EXIF, localização GPS, modelo da câmara).
- A app não tem contas, publicidade, estatísticas nem cookies.
- Os álbuns ficam no navegador onde foram criados. Num **computador partilhado**, quem usar o mesmo navegador na mesma conta do computador consegue abri-los, a não ser que ligues a palavra-passe em **Privacidade e armazenamento**. Com ela, os álbuns ficam cifrados; sem ela, não há forma de os recuperar.

Para levar um álbum para outro telemóvel, usa **Exportar álbum para partilha** e envia o ficheiro como quiseres (cabo, Bluetooth, Quick Share…). Sem palavra-passe, quem tiver o `.zip` consegue ver as fotografias; com **Proteger com palavra-passe**, só o abre no Folio (2.6.1 ou mais recente) quem a souber. Se a perderes, esse ficheiro não se abre.

A cifra impede de ler, não de apagar: guarda uma cópia dos originais e dos álbuns exportados num disco que fique desligado.

## Instalar no Android

1. Abre https://edocsil90.github.io/folio/ no **Chrome**.
2. Toca no menu **⋮** → **Adicionar ao ecrã principal** → **Instalar**.
3. O Folio passa a abrir como uma app, em ecrã inteiro e sem internet.

> As fotografias ficam guardadas nesta instalação do Chrome. Se limpares os dados do Chrome ou desinstalares a app, os álbuns são apagados. Exporta os álbuns importantes de vez em quando.

## Imprimir numa gráfica

No álbum: **⋯ → Imprimir**. Escolhe a encadernação, o formato, a resolução e o fundo das páginas, e gera os PDF.

- O **miolo** tem no mínimo 20 páginas, em número par. Se faltarem páginas, entram em branco no fim.
- A **sangria**, a **margem da capa** e a **largura da lombada** dependem da gráfica, do papel e do número de páginas. **Confirma estes valores com a gráfica** antes de enviar.
- Os PDF são em RGB (sRGB). A app avisa quando uma fotografia tem pouca resolução para o tamanho escolhido.

## Segurança

- **Zero dependências externas:** HTML, CSS e JavaScript puro, sem bibliotecas nem CDNs. As letras estão na pasta `fonts/` do próprio site.
- **Content Security Policy** restritiva: só recursos do próprio site, `data:` e `blob:` para imagens. O script é autorizado por hash e os Trusted Types estão ativos.
- **Sem `innerHTML`** com dados do utilizador ou de ficheiros importados: o texto entra sempre com `textContent` e os elementos são criados com `document.createElement`.
- **Cifra opcional:** AES-GCM de 256 bits com WebCrypto. A chave dos dados é aleatória e fica protegida por uma chave derivada da palavra-passe (PBKDF2-SHA-256, 600 000 iterações). A palavra-passe nunca é guardada e a chave só existe em memória enquanto a app está desbloqueada.
- **`.zip` protegido:** AES-GCM de 256 bits por blocos, com chave derivada da palavra-passe do ficheiro (PBKDF2-SHA-256, 600 000 iterações, sal novo em cada ficheiro). Qualquer alteração, corte ou troca de blocos impede a abertura.
- **Importação validada:** estrutura do `.zip`, nomes dos ficheiros, tamanhos, CRC e todos os campos do `album.json` são verificados antes de guardar.

## Ficheiros

| Ficheiro | Para que serve |
| --- | --- |
| `index.html` | A app inteira (HTML, CSS e JavaScript) |
| `sw.js` | Service worker: guarda só os ficheiros da app, para funcionar sem internet |
| `manifest.json` | Nome, ícones e cores da app instalada |
| `icon-*.png` | Ícones da app |
| `fonts/` | Tipos de letra (WOFF, licença SIL Open Font License — ver `fonts/OFL.txt`) |
| `testes/integridade.py` | Verificação antes de publicar (não faz parte da app) |
| `testes/app.mjs` | Testes da app num Chrome real (não faz parte da app) |
| `.github/workflows/publicar.yml` | Corre a verificação e só publica se ela passar |

## Publicar uma nova versão

1. Substitui os ficheiros alterados neste repositório.
2. Em `sw.js`, muda o número em `VERSION` (por exemplo `folio-v2.2.0` → `folio-v2.2.1`) e, no `index.html`, o `APP_VERSION`. Os dois números têm de ser iguais: sem isso, os telemóveis ficam na versão que já têm.
3. Se alterares o JavaScript do `index.html`, atualiza também o hash `sha256-…` em `script-src`, na `Content-Security-Policy` no topo do ficheiro. Sem isso, a app não arranca. O teste do passo 5 mostra o hash correto na mensagem de erro.
4. O bloco `<script type="application/json" id="folio-config">` (opções de apoio) pode ser editado sem mudar o hash.
5. O GitHub corre `testes/integridade.py` em cada alteração: versões, hash, CSP e ficheiros offline. Depois corre `testes/app.mjs`, que experimenta a app num Chrome: metadados, exportar e importar, ficheiros adulterados, cancelar, falta de espaço, palavras-passe, atualização e uso sem internet. Se algo estiver errado, não publica e o site fica na versão anterior; o motivo aparece no separador **Actions**. No computador: `python3 testes/integridade.py` e `node testes/app.mjs` (só precisam de Python, Node e Google Chrome).

Isto exige que, em **Settings → Pages → Source**, esteja escolhido **GitHub Actions**.

Depois de publicar, quem tiver a app aberta vê o aviso “Há uma versão nova do Folio” e toca em **Atualizar**. Quem a abrir mais tarde recebe a versão nova na abertura seguinte.

## Apoiar o projeto

Se o Folio te for útil, podes apoiá-lo no menu da app: **Apoiar este projeto**.

## Licença

[GNU General Public License v3.0](LICENSE)
