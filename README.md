# Folio: travel photo albums

Travel photo albums for your phone, with the look of a coffee-table book: elegant covers, wide margins, captions and dates. Photos are stored **only on your phone**.

**Open the app:** https://edocsil90.github.io/folio/

> The app's interface is in European Portuguese. Labels are quoted here as they appear on screen, with a translation.

## What it does

- **Automatic album:** choose a style and your photos, and Folio builds the album for you (title from the dates, front cover, back cover, and pages in photo order). At the end it opens the book in 3D.
- **Albums** with a customisable cover: title, subtitle, dates, colour, photo or illustration, in a **classic** or **large title** style. The title can be on the left, centred or on the right, in three sizes. Dates can be shown in full, as month and year, as the year only, or not at all.
- **Cover photo** from the album or straight from the gallery (just for the cover), with adjustable position and zoom.
- **Back cover** with text and up to 4 photos, from the album or the gallery.
- **Gallery import** of several photos at once, with automatic compression.
- **Page layouts:** Destaque (feature), Inteira (full page), Duas fotos (two photos), Grelha (grid), Página dupla (double-page spread), Frase e foto (quote and photo) and Texto (text), with a choice of background colour. Each page keeps its own photos: you choose which photos go on each page (from the album or the gallery), and they move with the page.
- **Autosave:** every change is saved right away, with no Save button.
- **Pages with margins or edge to edge:** in the edge-to-edge style, photos fill the whole page, up to the trim.
- **Fonts:** nine font styles (Clássica, Garamond, Editorial, Moderna, Cartaz, Manuscrita, Elegante, Minimal and Caligrafia) and three text sizes per album. Except for Clássica, which uses the device's own fonts, they ship with the app, so the PDF looks the same on any device.
- **Framing and zoom:** for each photo you choose the point that must stay visible when the page crops it, and you can zoom in or out. Zooming out shows more of the photo, even if margins appear on an edge-to-edge page (the app warns you). For tall photos (phone held upright, 16:9, 20:9), the automatic crop sits slightly above the centre.
- **Captions:** one screen to write captions only on the photos you choose, and to show or hide dates.
- **Text pages** with a kicker, title, text and original illustrations. The text can go in 9 positions on the page and in different sizes.
- **Page numbers**, visible or hidden.
- **Organiser** in double pages, to see the book as it will look, with a preview of each page as printed.
- **Swap a photo** with another one in the album, or for a new one from the gallery.
- **3D book** to leaf through the album: front, spine, side and back cover.
- **Print-shop output:** creates two PDFs, the inside pages and the full cover (back, spine and front), with bleed. Sizes: 20×20, 19×27, 27×19 and 27×27 cm. Bindings: lay-flat, traditional or softcover.
- **Phone-to-phone sharing** in a single `.zip` file, with no cloud involved. The file can be **password-protected** (optional).
- **Password (optional):** encrypts albums, captions and photos on this device. The app locks itself after 5 minutes in the background, and the menu also has **Bloquear agora** (lock now).
- **Works offline** after the first visit.
- **Update notice:** when there is a new version, the app shows “Há uma versão nova do Folio” with an **Atualizar** (update) button. You can also check in **Privacidade e armazenamento → Procurar atualizações** (privacy and storage → check for updates).

## Photos from different phones

Photos keep their original aspect ratio (4:3, 16:9, 20:9…). They are reduced to about 7.7 megapixels: a 4:3 photo becomes 3200 × 2400 and a 20:9 photo about 1860 × 4130, which is enough to print a full page up to 20 × 20 cm. In the Destaque and Duas fotos layouts (with margins) the photo is shown whole. On full pages, edge-to-edge pages, grids and covers it is cropped to fill the space, and the framing decides what stays visible. HEIC/HEIF photos do not open in Chrome: choose JPEG in your phone's camera settings.

## Privacy

- Photos are **never** sent to GitHub, external servers or the cloud. They stay in the phone's local storage (IndexedDB).
- On import, each photo is redrawn on a `<canvas>`. This **removes the metadata** (EXIF, GPS location, camera model). Only the capture date is read, for the caption.
- The app has no accounts, ads, analytics or cookies.
- Albums stay in the browser where they were created. On a **shared computer**, anyone using the same browser under the same computer account can open them, unless you turn on the password in **Privacidade e armazenamento** (privacy and storage). With the password, albums are encrypted; if you forget it, there is no way to recover them.

To move an album to another phone, use **Exportar álbum para partilha** (export album for sharing) and send the file any way you like (cable, Bluetooth, Quick Share…). Without a password, anyone who has the `.zip` can see the photos. With **Proteger com palavra-passe** (protect with a password), only someone who knows the password can open it, in Folio 2.6.1 or later. If you lose the password, that file cannot be opened.

Encryption stops people from reading your photos, not from deleting them: keep a copy of the originals and of the exported albums on a drive that stays disconnected.

## Install on Android

1. Open https://edocsil90.github.io/folio/ in **Chrome**.
2. Tap the **⋮** menu → **Add to Home screen** → **Install**.
3. Folio now opens as an app, full screen and offline.

> Photos are stored in this Chrome installation. If you clear Chrome's data or uninstall the app, the albums are deleted. Export important albums from time to time.

## Print at a print shop

In the album: **⋯ → Imprimir** (print). Choose the binding, size, resolution and page background, and create the PDFs.

- The **inside pages** number at least 20, always an even number. If pages are missing, blank ones are added at the end.
- The **bleed**, the **cover margin** and the **spine width** depend on the print shop, the paper and the number of pages. **Check these values with the print shop** before sending.
- The PDFs are in RGB (sRGB). The app warns you when a photo's resolution is too low for the chosen size.

## Security

- **No external dependencies:** plain HTML, CSS and JavaScript, with no libraries or CDNs. The fonts are in the site's own `fonts/` folder.
- **Strict Content Security Policy:** only the site's own resources, plus `data:` and `blob:` for images. The script is allowed by hash, and Trusted Types are on.
- **No `innerHTML`** with user data or imported files: text always goes in through `textContent`, and elements are created with `document.createElement`.
- **Optional encryption:** 256-bit AES-GCM with WebCrypto. The data key is random and is protected by a key derived from the password (PBKDF2-SHA-256, 600,000 iterations). The password is never stored, and the key exists only in memory while the app is unlocked.
- **Protected `.zip`:** 256-bit AES-GCM in chunks, with a key derived from the file's password (PBKDF2-SHA-256, 600,000 iterations, a new salt for each file). Any changed, truncated or swapped chunk prevents the file from opening.
- **Validated import:** the `.zip` structure, file names, sizes, CRC and every field of `album.json` are checked before anything is saved.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | The whole app (HTML, CSS and JavaScript) |
| `sw.js` | Service worker: stores only the app's files, so that it works offline |
| `manifest.json` | Name, icons and colours of the installed app |
| `icon-*.png` | App icons |
| `fonts/` | Fonts (WOFF, SIL Open Font License; see `fonts/OFL.txt`) |
| `tests/integrity.py` | Check that runs before publishing (not part of the app) |
| `tests/app.mjs` | Tests of the app in a real Chrome (not part of the app) |
| `.github/workflows/publish.yml` | Runs the checks and publishes only if they pass |
| `.github/dependabot.yml` | Monthly proposals to update the actions used by the workflow |
| `SECURITY.md` | How to report a vulnerability in private |

## Publish a new version

1. Replace the changed files in this repository.
2. In `sw.js`, change the number in `VERSION` (for example `folio-v2.2.0` → `folio-v2.2.1`) and, in `index.html`, change `APP_VERSION`. The two numbers must match: otherwise, phones stay on the version they already have.
3. If you change the JavaScript in `index.html`, also update the `sha256-…` hash in `script-src`, in the `Content-Security-Policy` at the top of the file. Without this, the app does not start. The check in step 5 shows the correct hash in its error message.
4. The `<script type="application/json" id="folio-config">` block (support options) can be edited without changing the hash.
5. On every change, GitHub runs `tests/integrity.py` (versions, hash, CSP and offline files) and then `tests/app.mjs`, which tries the app in Chrome: metadata, export and import, tampered files, cancelling, running out of space, passwords, updating and offline use. If anything is wrong, nothing is published and the site stays on the previous version; the reason appears in the **Actions** tab. On a computer: `python3 tests/integrity.py` and `node tests/app.mjs` (they need only Python, Node and Google Chrome).

This requires **GitHub Actions** to be selected in **Settings → Pages → Source**.

After publishing, anyone with the app open sees the new version notice and taps **Atualizar** (update). Anyone who opens it later gets the new version the next time they open it.

## Support the project

If you find Folio useful, you can support it from the app's menu: **Apoiar este projeto** (support this project).

## License

[GNU General Public License v3.0](LICENSE)
