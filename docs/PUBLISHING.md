# Publishing

This document is for maintainers releasing LoomMark to GitHub and the Visual Studio
Marketplace.

## One-Time Setup

1. Confirm that the `llingshu` publisher exists in both the Visual Studio Marketplace and Open VSX.
2. Visual Studio Marketplace: on the [publisher management page](https://marketplace.visualstudio.com/manage/publishers/llingshu),
   open Trusted Publishing and create a policy with repository owner `llingshu`, repository
   `vscode-loommark`, workflow `release.yml` and no environment. No token is stored.
   Open VSX: add its token as the `OVSX_PAT` GitHub Actions secret.
3. Enable GitHub private vulnerability reporting and Discussions for the repository.
4. Protect the default branch and require the CI workflow.

## Release Checklist

1. Update the version in `package.json` and `package-lock.json` together with `npm version`.
2. Move entries from `Unreleased` into a dated section in `CHANGELOG.md`.
3. Update `CITATION.cff` version and release date.
4. Run `npm ci`, `npm run check`, and `npm run package`.
5. Install `artifacts/loommark.vsix` in a clean VS Code profile and smoke-test opening, editing,
   saving, themes, settings, and reopening the source editor.
6. Commit the release metadata and create an annotated `vX.Y.Z` tag.
7. Push the tag. The release workflow validates the version, publishes the same VSIX to the Visual
   Studio Marketplace and Open VSX, creates a GitHub release, and attaches the VSIX.

Never commit a PAT, VSIX, `dist/`, or `node_modules/`.

## Manual Publishing

Build and inspect one VSIX, then publish that exact file to both registries:

```bash
npm ci
npm run package
OVSX_PAT="..." npm run publish:openvsx
```

The equivalent direct command is:

```bash
ovsx publish artifacts/loommark.vsix -p "<Open VSX token>"
```

Tokens supplied through environment variables are preferable to command-line arguments because
command arguments can be retained in shell history or process listings.

Personal access tokens for the Visual Studio Marketplace are retired. The release workflow uses
Trusted Publishing (`vsce publish --oidc`, vsce 4 or later). Without the workflow, upload the VSIX by
hand on the publisher management page. Open VSX supports `OVSX_PAT` and the `-p`/`--pat` option.

If one destination refuses a release, the others are still published. Re-run the failed job, or
start the Release workflow by hand with the tag.
