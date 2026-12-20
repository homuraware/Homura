# Custom Logo & Favicon Drop-in Guide

Once you finish creating your custom Homura logo and favicon, drop them into `branding/homura/` using these exact filenames:

1. **Main App Logo (256x256 or 512x512 RGBA PNG):**
   - `branding/homura/custom-logo.png` (and optionally `branding/homura/homura-logo.svg` for crisp vector UI)
2. **Favicon / Small Icon (optional override for 16x16 & 32x32):**
   - `branding/homura/custom-favicon.png`

Then run:

```powershell
node scripts/build_branding_icons.mjs
```

This automatically generates:
- `branding/homura/homura.ico` (multi-resolution Windows executable/shortcut icon)
- `branding/homura/document.ico` (associated HTML/file icon)
- `branding/homura/default16.png`, `default32.png`, `default48.png`, `default64.png`, `default128.png`, `default256.png`
