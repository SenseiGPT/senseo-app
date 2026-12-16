# Publishing standalone updates

Release repository: https://github.com/SenseiGPT/senseo-app

The public repository receives installers and update metadata. Publishing application
source is a separate choice. Never upload local databases, `.env`, archives, recovery
keys, `.deployment-test` or source installation credentials as release assets.

## Build a stable version

Use a maintained Windows x64 JDK 17. On the development computer:

```powershell
cd desktop
# Clear an override left by an earlier release command; use package.json's version.
Remove-Item Env:DOJO_APP_VERSION -ErrorAction SilentlyContinue
npm ci
npm run typecheck
npm test
npm run dist:local
npm run test:local-package
```

The application version is now `0.0.1` in package.json and package-lock.json.
It generates `latest.yml`, which the configured updater reads. An explicitly set
`DOJO_APP_VERSION` overrides package.json; clear an older `2.0.0` override before
building. Do not rename preview metadata to publish a preview as a stable release.
Keep the application ID, package name and installer configuration consistent across
future versions so that an update retains the existing profile and data directory.

Run the backend tests and isolated UI/restore checks listed in LOCAL-INSTALLER.md,
then test installation, upgrade and recovery on a clean Windows machine. Obtain
the trainer's acceptance of converted data before replacing the old installation.
Code signing is not yet configured; Windows may show an unknown-publisher prompt.

## Publish the assets

In GitHub, open **SenseiGPT/senseo-app → Releases → Draft a new release**.
For the first version, create tag `v0.0.1` and attach these generated files
from `desktop/release/standalone-preview`:

- `Dojo-Manager-Setup-0.0.1-x64.exe`
- `Dojo-Manager-Setup-0.0.1-x64.exe.blockmap`
- `latest.yml`

Keep the generated names and metadata unchanged: `latest.yml` includes the
installer filename, SHA-512 and byte count. Upload all assets before publishing;
mark the stable release as the latest release, without the pre-release flag.
The configured HTTPS feed is
`https://github.com/SenseiGPT/senseo-app/releases/latest/download/`.
Only a person with repository write access can publish. No GitHub token is embedded
in the trainer's app, and this migration has not uploaded source or release assets.

The previous development versions started with `2.0.0-preview`, so `0.0.1` is a
lower version. Install `0.0.1` manually once over that development installation;
the updater will not offer it as a newer release. Preserve the app ID, data and
recovery material. Make the `v0.0.1` release explicitly Latest if higher-numbered
development releases were already published.

For the next update, run `npm version patch --no-git-tag-version` in desktop to set
the version to `0.0.2`, build, use tag `v0.0.2`, and publish the three matching
assets as the latest release. Existing installed copies discover the version on
their next check and offer **Изтегли новата версия**, then **Архивирай и обнови**.
The owner must keep their recovery key separately; a local pre-update archive does
not replace an off-device backup. Use the existing automatic backup folder feature
for OneDrive or Google Drive synchronization.

## Local release directory

Only the current build needs to stay under `desktop/release`. Older local installer
outputs, including the temporary archive made during the version reset, were
deleted at the owner's request. These are build artifacts, not the installed app
or its club database. Do not
delete `%APPDATA%/dojo-local-preview` to tidy release files. Keep published release
assets available for existing downloads and updates; local cleanup does not remove
anything from GitHub Releases.

## Names, versions and icons

- `desktop/package.json` → `version`: the application's version. Use
  `npm version patch --no-git-tag-version` from desktop to update both package.json
  and package-lock.json, for example from `0.0.1` to `0.0.2`. Use `minor` or `major`
  instead of `patch` when you intend that version increment.
- `desktop/electron-builder.local.cjs` → `productName`: the visible Windows app,
  executable and shortcut name, currently `Dojo Manager`.
- The same builder file → `artifactName`: the installer filename. Its fixed prefix
  can be changed to `Dojo-Setup-`; retain `${version}`, `${arch}` and `${ext}` so
  different releases get different filenames. Publish the exact generated names
  and matching `latest.yml` together.
- The same builder file → `win.icon`: the Windows icon, currently `build/icon.ico`.
  The supplied logo is kept in `desktop/build/icon-source.png`. To replace it,
  save a new source image there and run
  `powershell -NoProfile -File scripts/set-windows-icon.ps1` from desktop. This
  creates a multi-resolution ICO without redrawing or stretching the source.
- Keep `appId`, package.json's internal `name`, and `extraMetadata.name` stable
  across updates. They identify the existing installation and local profile.
  A cosmetic rename is not a reason to reset those identifiers.

The package smoke test reads productName directly from the builder configuration,
so changing the visible name also changes the executable it verifies. Rerun the
package check after rebuilding.

Changing a setting affects the next build. It does not alter an already installed
copy. Build and install or publish that version to deliver the setting change.

## Repeatable next-release workflow

Double-click `release.bat` in the project root for the whole developer workflow.
It checks Node.js/Maven/JDK 17, runs backend tests, installs the locked desktop
dependencies, runs type checks and desktop tests, increases the patch version,
builds the installer and checks the packaged app. A failure stops the sequence.
It works regardless of the terminal's current directory. Two copies cannot build
at the same time through this entry point.

```powershell
.\release.bat          # Next patch version: 0.0.1 -> 0.0.2
.\release.bat minor    # Next minor version
.\release.bat major    # Next major version
.\release.bat current  # Rebuild/retry without another version increase
```

The console stays open so you can read the result. Add `--no-pause` after the mode
for terminal/automation use, for example `release.bat current --no-pause`.
The script builds locally; it does not commit, push, publish a GitHub Release or
install the app. If a build fails after the version increase, use `current` when
retrying. The frontend/backend verification runs before increasing the version.

The trainer never runs these commands. The installed app checks the GitHub feed
automatically about 10 seconds after startup, then every six hours while running.
After login, a newer published version produces an update banner with download
and install actions. The manual check button is only a fallback. GitHub does not
push into a closed/offline app; it discovers the release on its next online check.

From the project root, run backend tests, then build the next patch version:

```powershell
mvn --file backend/pom.xml clean verify
cd desktop
Remove-Item Env:DOJO_APP_VERSION -ErrorAction SilentlyContinue
npm version patch --no-git-tag-version
npm run typecheck
npm test
npm run dist:local
npm run test:local-package
```

Commit and push the source and both version files. Create a GitHub Release with
the matching `v` tag, upload that version's installer, blockmap and `latest.yml`,
leave the pre-release checkbox unchecked for this update channel, explicitly mark
it Latest, and publish. Then check for updates inside the previously installed
lower version. A Git push alone does not publish binaries.

## Verification still required before handoff

The packaged updater and simulated UI/backup failures have automated coverage.
A real published download, NSIS upgrade, installer cancellation, uninstall/reinstall,
and recovery on another Windows computer still need acceptance. Do not assume that
reinstalling an older application can open a newer database; restore an appropriate
archive into a separate empty installation if rollback is necessary.
