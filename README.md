[![Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/mattwalk)

# uk-passport-photo-code-host

Self-host **UK digital passport photo codes** (the short URL you give customers for the GOV.UK passport application). This Cloudflare Worker stores JPEGs in R2 and serves them only when His Majesty's Passport Office (HMPO) presents a valid signed token — see [GOV.UK: Photo code for digital passport photos](https://www.passport.service.gov.uk/help/photo-codes).

---

## Prerequisites

- A **Cloudflare account** with a payment method on file (needed for R2).
- A **short domain** that fits HMPO's URL rules — see [docs/DOMAIN_CONSTRAINTS.md](docs/DOMAIN_CONSTRAINTS.md).
- **Node.js 20+** — if you're new to Node, follow [docs/PREREQUISITES.md](docs/PREREQUISITES.md) first.

---

## Setup

### 1. Cloudflare account and domain

1. Create an account at [dash.cloudflare.com](https://dash.cloudflare.com/).
2. Go to **Manage account → Billing** and add a payment method.
3. Register a short domain (e.g. `jg-p.ca`) or point an existing domain's nameservers to Cloudflare.

### 2. Clone and install

```bash
git clone https://github.com/matthewwalk/uk-passport-photo-code-host.git
cd uk-passport-photo-code-host
npm install
npx wrangler login
```

### 3. Create the R2 bucket

Open **R2** in the Cloudflare dashboard and complete its onboarding flow, then create the bucket:

```bash
npx wrangler r2 bucket create uk-passport-photo-code-host
```

Set a 30-day retention policy so old uploads are cleaned up automatically:

```bash
npx wrangler r2 bucket lifecycle add uk-passport-photo-code-host expire-photos photos/ --expire-days 30
```

### 4. Deploy and set the upload secret

```bash
npm run deploy
npx wrangler secret put UPLOAD_SECRET
```

Use a long random string — store it in a password manager. This is the password photographers use to upload photos.

### 5. Attach your custom domain

In the Cloudflare dashboard: **Workers & Pages** → your worker → **Settings → Domains & Routes → Custom Domain** → add the hostname customers will see (e.g. `jg-p.ca`). Wait for SSL to go active.

---

## Uploading photos

1. Export a JPEG between 50 KB and 10 MB (~3 MB is ideal), at least **600×750 pixels** ([GOV.UK digital photo rules](https://www.gov.uk/photos-for-passports)).
2. Open `https://YOUR_DOMAIN/__upload` in a browser, enter the upload secret, choose the file, and copy the URL shown.

![upload](./fixtures/upload.png)

Or use the CLI:

```bash
curl -sS -X POST "https://YOUR_DOMAIN/__upload" \
  -H "Authorization: Bearer YOUR_UPLOAD_SECRET" \
  -F "photo=@/path/to/photo.jpg;type=image/jpeg"
```

1. Give the customer the URL from the response.

---

## Local development

```bash
cp .dev.vars.example .dev.vars   # then set UPLOAD_SECRET in .dev.vars
npm run dev
```

Open the URL Wrangler prints (usually `http://localhost:8787/__upload`). `GET /{code}` returns 401 without HMPO's token — that's expected.

---

## Configuration


| Variable              | Required | Description                                              |
| --------------------- | -------- | -------------------------------------------------------- |
| `UPLOAD_SECRET`       | Yes      | Bearer token for uploads. Set via `wrangler secret put`. |
| `HMPO_PUBLIC_KEY_URL` | No       | Override the default HMPO public key URL.                |
| `HMPO_PUBLIC_KEY_PEM` | No       | Inline PEM string; skips the key fetch entirely.         |


For local dev, copy `[.dev.vars.example](.dev.vars.example)` → `.dev.vars` (never commit `.dev.vars`).

---

## Troubleshooting


| Symptom                                               | Fix                                                                                                                                                                                                      |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wrangler r2 bucket create` → error 10042             | Finish R2 onboarding in the dashboard (billing must be set up first).                                                                                                                                    |
| Upload returns 401                                    | Wrong `UPLOAD_SECRET` or missing `Authorization: Bearer` header.                                                                                                                                         |
| Upload returns 400 (dimensions)                       | JPEG must be at least 600×750 pixels per GOV.UK; resize or re-export from your camera/booth.                                                                                                                |
| **429** / “Too Many Requests”                         | Rate limit hit; wait for `Retry-After` seconds or increase `[[ratelimits]]` limits in `[wrangler.toml](wrangler.toml)`.                                                                                  |
| Browser returns 401 on `/{code}`                      | Normal — only HMPO sends the signed request.                                                                                                                                                             |
| Photo fails after ~30 days                            | The R2 lifecycle rule deleted it. Re-upload and issue a new code.                                                                                                                                        |
| Upgrading from an older clone named `passport-photos` | Your Worker/R2 may still use the old names. Either set `name` and `bucket_name` in `[wrangler.toml](wrangler.toml)` to match what you already have in Cloudflare, or create the new bucket and redeploy. |


For Cloudflare platform or billing issues, contact [Cloudflare support](https://dash.cloudflare.com/).

---

## License

MIT