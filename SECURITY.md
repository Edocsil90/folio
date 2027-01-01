# Security policy

## Supported versions

Only the latest version, the one published at https://edocsil90.github.io/folio/, receives fixes.

## Report a vulnerability

Please do not open a public issue. Use **Security → Report a vulnerability** in this repository: only the maintainer can see the report.

Include the version (shown in the app under **⋯ → Privacidade e armazenamento**, privacy and storage), the browser, and the steps to reproduce the problem. Do not send personal photos or albums: an example with made-up images is enough.

This is a personal project, so there is no guaranteed response time and no bug bounty.

## What matters most

- Any way for photos, captions or albums to leave the device without the user asking for it.
- Running code from an imported `.zip` file, a title or a caption.
- Location or camera metadata left in stored or exported photos.
- Reading password-protected albums or `.zip` files without the password.

## Known limits

- Someone who controls the unlocked phone or computer, or a malicious browser extension, can see what the app shows.
- Without a password, albums are not encrypted on the device, and exported `.zip` files can be opened by anyone who has them.
- A forgotten password cannot be recovered.
