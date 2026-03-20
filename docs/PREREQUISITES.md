# Prerequisites (for people new to Node.js)

This project uses **Cloudflare Wrangler**, which runs on **Node.js**. You only need Node for **setup and deploy** (and optional local testing)—not for day-to-day photo uploads (those use a browser or `curl`).

**Required:** **Node.js 20 or newer** (LTS recommended). npm is included with the official Node installer.

---

## 1. Install Node.js (pick one method)

### Option A — Official installer (simplest on Mac / Windows)

1. Open **[https://nodejs.org/](https://nodejs.org/)**.
2. Download the **LTS** build (not “Current” unless you know you want it).
3. Run the installer; accept defaults.
4. **Fully quit and reopen** your terminal (or VS Code / Cursor) so `PATH` updates.

### Option B — macOS with Homebrew

```bash
brew install node@20
```

If `node` is not found afterward, follow Homebrew’s “caveats” to link or add `node@20` to your `PATH`.

### Option C — Windows with winget

```powershell
winget install OpenJS.NodeJS.LTS
```

Restart the terminal after install.

### Option D — Version managers (if you already use one)

This repo includes **`.node-version`** (20). Tools like **fnm**, **nvm**, or **asdf** will pick it up automatically in many setups:

```bash
# Example with fnm (after fnm is installed)
fnm install
fnm use
```

---

## 2. Check that it worked

In a **new** terminal window:

```bash
node -v    # should print v20.x.x or v22.x.x (or newer LTS)
npm -v     # should print a version number
npx -v     # should print a version number
```

If any command says **“command not found”**:

- You likely need to **restart the terminal** (or reboot) after installing.
- On Windows, confirm “Add to PATH” was enabled in the Node installer; reinstall if unsure.
- Avoid mixing an old system Node with a new install—use one install path only.

---

## 3. Project commands (after Node works)

From the repository root:

```bash
npm install
npx wrangler login
```

`npm install` downloads Wrangler and other dependencies into `node_modules/`.  
`npx` runs the local Wrangler binary (you do **not** need a global `wrangler` install).

If **`npx` fails** but `npm` works:

```bash
./node_modules/.bin/wrangler login
```

(Use the same pattern for other Wrangler commands, or fix `npx` / PATH using the steps above.)

---

## 4. Corporate laptops

Some employers block installs or restrict the terminal. In that case:

- Use **IT-approved** Node LTS or a **developer VM** / **cloud shell** where Node is allowed.
- Wrangler **`login`** opens a browser OAuth flow—you need a machine where that is permitted.

---

## 5. What you do *not* need

- **Global** `npm install -g wrangler` (optional; local `npx wrangler` is enough).
- **Python, Java, Docker** — not required for this repo unless you choose to add your own tooling.

---

## Summary checklist

| Step | Command / action |
|------|------------------|
| Install Node 20+ LTS | [nodejs.org](https://nodejs.org/) or package manager above |
| New terminal | Quit and reopen |
| Verify | `node -v`, `npm -v`, `npx -v` |
| Dependencies | `npm install` in repo root |
| Cloudflare login | `npx wrangler login` |

Then continue with the main [README](../README.md) from “Enable R2 and create the bucket”.
