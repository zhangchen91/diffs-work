# Promoting `dsh-diffs-work` to the DSH plugin marketplace

Researched 2026-12-21 — the marketplace is **[awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)**
 (site: <https://awesome-dsh-plugin.com>, catalog: 15k+ plugins). It is a GitHub-PR-driven catalog,
 not a submission form: a listing is one YAML file in `data/plugins/`, and the generated READMEs /
 market index are rebuilt by maintainers after merge.

## What a listing requires

From `contributing.md` in that repo:

- The repo declares a `dsh.bundle` manifest in `package.json` (this is what makes `dsh plugin add`
  work). `dsh.client` alone is **not** enough. Our `plugins/dsh/package.json` declares
  `dsh.bundle.patch = ./cordis.patch.yml`, with that file next to it — satisfied.
- One file per plugin at `data/plugins/<owner>__<repo>.yml`. For a monorepo subpackage the URL
  points at the subdirectory, `name` uses `owner/repo#sub`, and the filename is
  `<owner>__<repo>--<subdir-parts>.yml`.
- Only `description.en` is required (single line, ends with a period). `description.zh` is optional.
- `category` must be one of the listed values. We use `git` (Git & Code Review), the same category
  as the reference `dsh-diff-approval` entry.
- Optional `icon` must be a GitHub-hosted raster image (png/jpg/webp, not SVG).
- Screenshots are declared in **our own** repo via `plugins/dsh/screenshots.json`.
- npm publishing is optional for listing but enables download counts and the market index. The
  published package's `repository` field must point back at the listed repo — ours points at
  `zhangchen91/diffs-work` with `directory: plugins/dsh`.

## Prepared artifacts in this repo

| File | Purpose |
|---|---|
| `plugins/dsh/marketplace/zhangchen91__diffs-work--plugins-dsh.yml` | The exact entry to submit |
| `plugins/dsh/assets/marketplace/icon.png` | 256×256 raster icon for the `icon:` field |
| `plugins/dsh/screenshots.json` | 3 storefront screenshots (paths relative to `plugins/dsh/`) |

## Submitting (needs a GitHub account with a fork)

```bash
# 1. Fork https://github.com/awesome-dsh-plugin/awesome-dsh-plugin on GitHub, then:
git clone git@github.com:<you>/awesome-dsh-plugin.git
cd awesome-dsh-plugin
git checkout -b add-dsh-diffs-work

# 2. Copy the prepared entry into place (filename must match the URL slug).
mkdir -p data/plugins
cp /path/to/diffs.work/plugins/dsh/marketplace/zhangchen91__diffs-work--plugins-dsh.yml \
   data/plugins/zhangchen91__diffs-work--plugins-dsh.yml

# 3. Pre-check locally (runs the same validation CI uses; exits non-zero on mistakes).
npm ci && node scripts/generate-readme.mjs

# 4. Commit, push to your fork, open a PR against awesome-dsh-plugin/main.
git add data/plugins/zhangchen91__diffs-work--plugins-dsh.yml
git commit -m "Add zhangchen91/diffs-work#dsh (git)"
git push -u origin add-dsh-diffs-work
```

Then open the PR at the URL GitHub prints. A maintainer checks the source, description accuracy,
category fit and duplicates before merging. Do **not** hand-edit the generated READMEs — after
merge the maintainers regenerate them from `data/plugins/*.yml`.

## Other discovery surfaces (no PR needed)

- **npm**: `dsh-diffs-work` is published on npm; storefronts pick it up automatically from the
  registry and show download counts.
- **DSH Discover tab**: users add the index source
  `https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json` under
  *Plugins → Discover → Index sources*, then search for `dsh-diffs-work`.
- **Our docs/website**: `apps/docs/.../integrate/deepseek-harness.mdx` (zh + en) carries the
  install command and feature list; both are deployed via Cloudflare Pages from `main`.
