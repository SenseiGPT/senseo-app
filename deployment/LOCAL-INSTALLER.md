# Standalone Windows preview

The preview installer is generated at:

`desktop/release/standalone-preview/Dojo-Local-Preview-Setup-2.0.0-preview.5-x64.exe`

It includes Electron, the standalone backend and a Windows x64 Java 17 runtime.
The trainer does not need Docker, Keycloak, PostgreSQL, MinIO, Java or a JDK
installed separately. The original Dojo UI uses the encrypted local database.

This is a test build, not the completed migration of an existing installation.
It uses the separate `Dojo Local Preview` application identity. The old 1.1.0
installation and its Docker data are not automatically imported, replaced or deleted.
Use the read-only converter described in [LEGACY-TRANSFER.md](LEGACY-TRANSFER.md)
to produce a restore archive. Keep the original installation until acceptance passes.

## Building

On the development computer, set `JAVA_HOME` to a Windows x64 JDK 17, then run:

```powershell
cd desktop
npm run dist:local
```

The preparation script builds the standalone backend and uses `jlink` to generate
the private Java runtime under `desktop/.native-runtime/local/java`. It preserves
the runtime's legal notices and records the JDK release and backend SHA-256 in
`runtime-manifest.json`. Generated runtime and installer files are ignored by Git.
Use a maintained JDK security release before distributing a production installer;
the initial local preview was built with the developer's Corretto 17.0.13 JDK.

The native package starts `electron/local-main.cjs`. Its file allowlist excludes
the old desktop system/authentication modules, Compose resources and dependencies
that the native process does not load. Old source and the previous nested Git
histories are retained locally under the ignored `.local-only/` folder. The
read-only converter is included in the active source tree for data transfer.

## Checks

```powershell
node scripts/check-local-backend.cjs --bundled-runtime
node scripts/check-local-backend.cjs --bundled-runtime --resources=release/standalone-preview/win-unpacked/resources
./node_modules/.bin/electron.cmd scripts/check-local-ui.cjs --bundled-runtime
./node_modules/.bin/electron.cmd scripts/check-local-ui.cjs --restore-test --bundled-runtime
npm run test:local-package
node scripts/check-local-package.cjs --check-update-feed
./node_modules/.bin/electron.cmd scripts/check-local-ui.cjs --bundled-runtime --update-ui-test
./node_modules/.bin/electron.cmd scripts/check-local-ui.cjs --bundled-runtime --password-test
```

The package check launches the actual packaged EXE hidden, with a unique test data
directory and a temporary loopback debugger. It verifies the copied backend hash,
first run, native IPC, local owner, member persistence and relogin while `JAVA_HOME`
points to a nonexistent directory. It does not install over an existing app.
The UI check exercises member registration, guardians, photos, documents, monthly
payments, training, tournaments, exams, camps and automatic backup recovery.
The update UI scenario uses test-only IPC responses and never starts an installer.
The optional package feed check contacts the actual HTTPS release feed.

## Unified updates

The package now checks the public release feed for
`SenseiGPT/senseo-app` after startup and every six hours while open.
Settings also offers a manual check. Downloads require a click; installation
requires another click on **Архивирай и обнови** while the local profile is unlocked.
Before installation, a complete `.kclocal` archive is created under the application's
data directory in `before-updates`. New data operations are blocked during this step.
If the archive fails, the backend stays running and the installer is not launched.
Both frontend and backend are replaced by the same installer; Java is included.

An existing database with pending schema migrations also gets an archive under
`before-migrations` before Flyway applies changes at login. Failure stops migration.
Restoring an older archive migrates only its temporary staged copy; the original
archive is retained. Automatic schema downgrades are not supported.

See [LOCAL-RELEASES.md](LOCAL-RELEASES.md) for the release assets and publishing steps.
The preview installer has not been published. The empty repository will show
that no update has been published until a stable release and `latest.yml` exist.

## Distribution work still required

- Complete trainer acceptance of the converted data; unsupported source states stop conversion.
- Complete trainer acceptance of remaining UI/domain workflows.
- Configure code signing and verify a real published installer upgrade end to end.
- Verify installer upgrade, uninstall/reinstall and recovery on a clean Windows PC.

The update feed is configured. No code-signing certificate is configured in this
preview; the installer is built locally and has not been published.
