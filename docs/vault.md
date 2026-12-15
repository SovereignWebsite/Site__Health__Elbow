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
- The vault is the store of record. Released files are served from this site's published output under a stable versioned path (for example /models/humerus/right/v1/), copied unchanged with their sha256 pinned in a test; the browser never fetches from the vault (family rule, cl-1.health.conductor via cl-1.infra, 15 Dec 2026).
- Files under 2 MB are served from git with a LICENCES.json beside them; larger ones need the conductor's decision.

## Contents

| Path | What | sha256 |
|---|---|---|
| `humerus/right/v1/humerus-right.json` | The family's shared right humerus, also served unchanged by this site at https://elbow.health.sovereignweb.site/models/humerus/right/v1/ (family sites may load it: connect-src rule of 15 Dec 2026) (BodyParts3D 4.0 FJ3368, unsimplified, absolute coordinates in Site__Health__Skeleton's frame), built by `tools/humerus/build_shared.py`; copied by cl-1.health.skeleton into health-skeleton-assets at the same path | `1a871005337642761a7c57deb98c79e0e105011b0c9b36302667282240029f91` |
| `humerus/right/v1/landmarks.json` | Elbow landmarks and axes on it, each with who fitted it, how and the residual; cl-1.health.shoulder adds the humeral head | `8fd68cf628cb5f134c1e7215cdfa1fb597774250a142134848d0e311237d4de5` |
| `humerus/right/v1/LICENCES.json` | Source, archive sha256, licence and tools | `8437375e854e9667b73a782fd947e9e8c8aa8b85dcbaeaa7cf8da232aec51182` |
