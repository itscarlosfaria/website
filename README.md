# SLOC website

Static home page for SLOC. It is plain HTML and CSS, with `index.html` at the repository root so GitHub Pages can deploy from the `main` branch root.

The page works at `https://itscarlosfaria.github.io/website/` and at a custom domain root because asset paths are relative.

## Link targets

These are the two destinations on the home page. Change the matching `href` values in `index.html` if they move.

| Card | Opens | Target |
| --- | --- | --- |
| iPhone driver demo | This site | `demo/` |
| Project SLOC | Public GitHub repo | `https://github.com/itscarlosfaria/ProjectSLOC` |

Project SLOC is an emergency map board served by a Python server, so it cannot run on GitHub Pages. The card link is labeled so visitors know it opens GitHub.

## `demo/` is a copy

`demo/` is an unchanged copy of the static files from [itscarlosfaria/app.demo](https://github.com/itscarlosfaria/app.demo) on branch `cursor/iphone-ems-nav-demo-3f85` (`index.html`, `app.js`, `routes.js`, `styles.css`, `manifest.webmanifest`, and `icons/`). That branch is the iPhone driver demo; `app.demo` `main` is empty and PR #1 is unmerged.

This repository is named `website`, so other GitHub Pages project sites will not appear under a custom domain attached here. Copying the demo into `demo/` keeps it on the same site.

To refresh the copy:

```bash
git clone --depth 1 --branch cursor/iphone-ems-nav-demo-3f85 https://github.com/itscarlosfaria/app.demo.git /tmp/app.demo-src
rm -rf demo
mkdir -p demo/icons
cp /tmp/app.demo-src/index.html /tmp/app.demo-src/app.js /tmp/app.demo-src/routes.js /tmp/app.demo-src/styles.css /tmp/app.demo-src/manifest.webmanifest demo/
cp /tmp/app.demo-src/icons/apple-touch-icon.png /tmp/app.demo-src/icons/icon-192.png /tmp/app.demo-src/icons/icon-512.png demo/icons/
```

Do not edit the files under `demo/` by hand. Change the demo in `app.demo`, then copy again.

## Enable GitHub Pages

1. Open this repository on GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Set the branch to **main** and the folder to **/ (root)**.
5. Save. After GitHub publishes the site, it is available at `https://itscarlosfaria.github.io/website/`.

`.nojekyll` is in the repository root so GitHub Pages serves the files as a plain static site.

## Custom domain

The domain name is not set yet, and this repository does not include a `CNAME` file.

When the domain is known:

1. In **Settings → Pages**, enter the domain under **Custom domain** and save.
2. GitHub will add a `CNAME` file with that domain. Leave that file in place.
3. At the DNS provider, point the domain at GitHub Pages (an apex `A`/`ALIAS` record, or a `www` `CNAME` to `itscarlosfaria.github.io`).
4. After DNS checks succeed, turn on **Enforce HTTPS**.

Until a custom domain is added, use the `github.io` URL above.

## Preview locally

```bash
python3 -m http.server 8080
```

Then open `http://127.0.0.1:8080/`.
