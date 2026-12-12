# @maltose/mini-program

uni-app Vue 3 + TypeScript mini-program, WeChat first. Shared domain logic comes
from `@maltose/core`; UI uses uview-plus.

## Commands

```bash
bun --filter @maltose/mini-program dev:mp-weixin
bun --filter @maltose/mini-program build:mp-weixin
bun --filter @maltose/mini-program typecheck
```

Build output lives in `dist/build/mp-weixin` (gitignored) and is imported into
WeChat DevTools.

## API base

`src/lib/graphql.ts` uses `VITE_API_BASE`, defaulting to `https://styunlen.cn`.
For local development, create `.env.local` (gitignored):

```bash
VITE_API_BASE=http://localhost:4337
```

Then start the built web server with `.env` from the repo root. In WeChat
DevTools, disable domain validation while pointing at localhost.

Production requires `styunlen.cn` in the request domain whitelist and the
`wp-content/uploads` host in the image/download domain whitelist. The live proxy
also needs the current web build deployed: older deployments reject unsigned
proxy calls with `Missing signature headers`.

## Status

Implemented: home post list with pagination/pull-to-refresh, article detail with
shared block model, native block rendering, highlight.js code blocks, and a
read-only comment section (latest 100, sanitized Markdown), email OTP login and
top-level comment posting. Not yet: replies, edit/delete, WeChat login,
paragraph anchors, image lightbox.
