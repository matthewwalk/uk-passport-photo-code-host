# Node.js prerequisites

You only need Node for **installing dependencies, running Wrangler, and deploying**. Day-to-day photo uploads use a browser or `curl`, not Node.

**Requirement:** **Node.js 20+** (install the **LTS** build from [nodejs.org](https://nodejs.org/) unless you know you want something else). `npm` and `npx` are included with Node.

---

## Install

1. Download **LTS** from [nodejs.org](https://nodejs.org/), run the installer, accept defaults.
2. **Quit and reopen** your terminal (or VS Code / Cursor) so `PATH` updates.

**Or** use a package manager:

- **macOS (Homebrew):** `brew install node@20` — if `node` is missing, follow Homebrew’s caveats to link or add `node@20` to `PATH`.
- **Windows:** `winget install OpenJS.NodeJS.LTS` — restart the terminal.

The repo includes [`.node-version`](../.node-version) (`20`). With **fnm**, **nvm**, or **asdf**, run `install` / `use` from the repo root as you usually would.

---

## Verify

In a **new** terminal:

```bash
node -v   # expect v20.x or newer
npm -v
npx -v
```

If any command is **not found**, restart the terminal (or reboot once). On Windows, confirm the Node installer had **Add to PATH** checked. Avoid mixing an old system Node with a new install.

Optional: from the repo root, `make verify-prereqs` runs [`scripts/verify-prereqs.sh`](../scripts/verify-prereqs.sh).

---

## Then

From the repository root:

```bash
npm install
npx wrangler login
```

If `npx` fails but `npm` works:

```bash
./node_modules/.bin/wrangler login
```

You do **not** need `npm install -g wrangler`, Python, Java, or Docker for this repo.

On **locked-down corporate laptops**, use IT-approved Node LTS and a machine where Wrangler’s **browser login** is allowed.

Continue with the main [README](../README.md) at **Create the R2 bucket** (setup step 3).
