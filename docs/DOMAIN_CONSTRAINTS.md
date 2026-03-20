# Domain rules (HMPO photo codes)

[GOV.UK](https://www.passport.service.gov.uk/help/photo-codes) expects a **short HTTPS URL**: subdomain **1–6** characters, TLD **2–3** characters, path (photo code) **6–8** characters. Example shape: `photo.co/yh8Y6K2s`.

**Before going live**, enter your real `https://your-host/yourcode` in the passport application (or HMPO’s supplier test flow) to confirm their UI accepts your hostname (e.g. hyphens in the subdomain).

**This Worker** only treats a path as a photo code if it matches `^[A-Za-z0-9]{6,8}$`. Reserved: `__upload`, `favicon.ico`, `robots.txt`.
