# Brisk

Shared todo lists in plain text, built as a [Bazaar](https://bzr.dev) example app. There is no app backend: each list lives in its owner's Bazaar database, and sharing a list is a Bazaar permission on it.

## Data

One collection, `todos`, in each user's own DB:

- list: `{ id, listId: id, type: 'list', name, createdAt }`
- item: `{ id, listId, type: 'item', text, done, due, doneBy, createdAt }`, `due` a local day (`YYYY-MM-DD`) or null

A list doc's `listId` is its own ID, so one filter, `{ listId }`, covers a list and everything in it. Sharing creates one permission with that filter:

- view: `read`
- edit: `read`, `insert`, `update`, `delete`. The filter also holds for writes, so an editor can't add items to other lists.

People come from the owner's Bazaar contacts (`permissions.create`, with a sharing notification) or an invite link (`permissions.links.create`, up to 10 people). Lists shared with you come from `permissions.granted`; each is read through a context on the owner's DB. Every list is a live subscription, so ticks and edits show up on every device at once.

## Keys

`j`/`k` move, `x` done, `e` edit, `d` delete, `n` new, `@` due date, `s` share, `esc` back. Due dates go in the text: `@sat`, `@today`, `@tomorrow`, `@12-24`, `@2026-12-24`.

## Run locally

Needs Node.js 24 or newer. The mock Bazaar comes with the Bazaar CLI, a dev dependency ([`@bzr/bazaar-cli`](https://www.npmjs.com/package/@bzr/bazaar-cli)):

```sh
pnpm install
pnpm exec bzr mock -i brisk -n Brisk -u http://localhost:5173   # mock Bazaar on localhost:3377
```

```sh
VITE_APP_ID=brisk pnpm dev
```

`pnpm format`, `pnpm lint` and `pnpm build` (type check + build) before a PR; CI runs the same, plus the release-age check.

## Installable

`public/manifest.webmanifest` and `public/sw.js` make Brisk installable. Nothing is cached for offline use, since Brisk needs Bazaar to show anything; offline, it shows `public/offline.html`. Installed, login uses a redirect, because a popup opens outside the app's window.

## Deploy

Every push to `main` deploys to GitHub Pages (`.github/workflows/deploy.yml`) at https://brisk.bzr-apps.dev. The app ID comes from the repository variable `BRISK_APP_ID`.
