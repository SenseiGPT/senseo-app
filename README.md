# Dojo

Windows desktop application for a karate club. One installer includes the original
React interface, Electron, a Java backend and its Java runtime. Club data stays on
the laptop in an encrypted database and encrypted attachments. A local profile
unlocks the data. Docker, Keycloak and a hosted backend are not required.

Start here: [complete user guide in Bulgarian](deployment/START-HERE.bg.md).

## Source layout

- `desktop/` — UI, native bridge, Windows packaging and verification scripts.
- `backend/` — local persistence, schema migrations, tests and read-only legacy converter.
- `deployment/` — installation, release and data-transfer instructions.

## Development and build

The developer needs Windows x64, Node.js 22 or newer, Maven and a maintained x64
JDK 17. Set `JAVA_HOME` to that JDK. The trainer only needs the installer.

```powershell
cd desktop
npm ci
npm run typecheck
npm test
npm run prepare:local
npm run dev
```

Backend tests, from the project root:

```powershell
mvn --file backend/pom.xml clean verify
```

Build the installer:

```powershell
cd desktop
npm run dist:local
npm run test:local-package
```

Build outputs go to `desktop/release/standalone-preview/`. Run the additional UI,
restore and transfer checks in [the installer guide](deployment/LOCAL-INSTALLER.md).
The current version is a test preview; trainer acceptance and production upgrade
verification remain required. See the guide for remaining migration work.

To prepare a new release, double-click `release.bat` in the project root. It runs
the checks, increases the patch version, builds the installer and verifies the
packaged app. Use `release.bat current` to rebuild without increasing the version.
This is a developer tool; the trainer installs Dojo and receives update notices
inside the app. Publishing the generated release assets is a separate step.

## What goes to GitHub

Commit the source tree described above, both dependency manifests and lockfile,
tests, SQL migrations, icons and build configuration. `.gitignore` allows these
paths and excludes private/local folders, credentials, databases, archives, build
outputs, runtimes and `node_modules`.

Run these commands **from this root folder**, not from `desktop` or `backend`:

```powershell
git status --short
git add .
git diff --cached --stat
git commit -m "Prepare standalone Dojo desktop application"
git push -u origin main
```

The repository is `https://github.com/SenseiGPT/senseo-app`.
The local repository is prepared with `main` and this `origin`; no commit or push
is performed automatically. If remote commits already exist, reconcile them before
pushing. Do not force-push over existing work.

Installers are uploaded separately as GitHub **Release assets** with their
generated update metadata. They are not committed as source files.
See [publishing updates](deployment/LOCAL-RELEASES.md).

## Data and recovery

The owner exports a recovery key and can create portable `.kclocal` archives.
Automatic archives can target a folder synchronized by OneDrive or Google Drive.
Keep the recovery key separate from archives. The live database stays local.
See [legacy transfer](deployment/LEGACY-TRANSFER.md) to import existing Docker data.

Old source and nested Git metadata are retained only in the ignored `.local-only/`
folder on the development computer. Existing application data, Docker volumes,
credentials, archives and signing keys are not deleted or published by cleanup.
