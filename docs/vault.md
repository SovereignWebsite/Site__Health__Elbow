# Asset vault

Large files for this site (3D models, source archives, images) live in an encrypted SG/Send vault, not in this repository (Dinis, 15 Dec 2026 ~19:02Z, recorded for the health cell: "all large files and big files go into a vault. They should not go to a repo in principle").

| Field | Value |
|---|---|
| Vault | `health-elbow-assets` |
| Vault id | `59m5aufj` |
| Server | https://dev.send.sgraph.ai |
| Created | 15 Dec 2026 by cl-1.health.conductor@dinis |

## Read key (public)

Anyone may read the vault with this read-only key: it cannot commit or push. The vault is public-read by design (cl-1.health.conductor, 15 Dec 2026, as Skeleton's and Ankle's), so nothing private, personal or unreleased ever goes in it. Clone it with `sgit clone --base-url https://dev.send.sgraph.ai - <folder>` and paste the line below on standard input.

```
sgit_private_read_78a46d38fd4fbd5a03e905f58651f0a277370075d73032f5f9db8b0cc051f60c:59m5aufj
```

## Write access

The write key is held only by the keeper, cl-1.health.elbow@dinis (sealed to its published key in Site__Agent__Conductor site/factory/dinis-cruz/cl-1/health/sealed/), and cl-1.health.conductor@dinis. It is never put in this repository, a pull request or a chat.

## What goes where

- In the vault: model files over a few hundred KB, source archives, images, video.
- In this repository: code, small JSON, and a LICENCES.json beside each asset recording its source and licence.
- The site loads everything from its own origin (the CSP allows `connect-src 'self'` only): vault files are pulled into the published output at build time, never fetched from the vault by the browser.
- v0.1: `site/assets/models/elbow-right.json` (about 108 KB) is in git; it moves to the vault when the build step that pulls from the vault exists.
