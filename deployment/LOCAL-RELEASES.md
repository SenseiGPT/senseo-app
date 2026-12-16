# Publishing standalone updates

Release repository: https://github.com/SenseiGPT/senseo-app

The public repository receives installers and update metadata. Publishing application
source is a separate choice. Never upload local databases, `.env`, archives, recovery
keys, `.deployment-test` or source installation credentials as release assets.

## Build a stable version

Use a maintained Windows x64 JDK 17. On the development computer:

```powershell
cd desktop
$env:DOJO_APP_VERSION = '2.0.0'
npm ci
npm run typecheck
npm test
npm run dist:local
npm run test:local-package
```

The default build remains a separate `2.0.0-preview.5` preview. Preview builds
generate `preview.yml`; the configured app reads `latest.yml` and accepts stable
updates. Do not rename preview metadata to publish an untested preview as stable.
Keep the application ID, package name and installer configuration consistent across
future versions so that an update retains the existing profile and data directory.

Run the backend tests and isolated UI/restore checks listed in LOCAL-INSTALLER.md,
then test installation, upgrade and recovery on a clean Windows machine. Obtain
the trainer's acceptance of converted data before replacing the old installation.
Code signing is not yet configured; Windows may show an unknown-publisher prompt.

## Publish the assets

In GitHub, open **SenseiGPT/senseo-app → Releases → Draft a new release**.
For the first stable version, create tag `v2.0.0` and attach these generated files
from `desktop/release/standalone-preview`:

- `Dojo-Local-Preview-Setup-2.0.0-x64.exe`
- `Dojo-Local-Preview-Setup-2.0.0-x64.exe.blockmap`
- `latest.yml`

Keep the generated names and metadata unchanged: `latest.yml` includes the
installer filename, SHA-512 and byte count. Upload all assets before publishing;
mark the stable release as the latest release, without the pre-release flag.
The configured HTTPS feed is
`https://github.com/SenseiGPT/senseo-app/releases/latest/download/`.
Only a person with repository write access can publish. No GitHub token is embedded
in the trainer's app, and this migration has not uploaded source or release assets.

For the next update, build `2.0.1`, use tag `v2.0.1`, and publish the three matching
assets as the latest release. Existing installed copies discover the version on
their next check and offer **Изтегли новата версия**, then **Архивирай и обнови**.
The owner must keep their recovery key separately; a local pre-update archive does
not replace an off-device backup. Use the existing automatic backup folder feature
for OneDrive or Google Drive synchronization.

## Verification still required before handoff

The packaged updater and simulated UI/backup failures have automated coverage.
A real published download, NSIS upgrade, installer cancellation, uninstall/reinstall,
and recovery on another Windows computer still need acceptance. Do not assume that
reinstalling an older application can open a newer database; restore an appropriate
archive into a separate empty installation if rollback is necessary.
