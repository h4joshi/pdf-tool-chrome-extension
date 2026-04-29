# Pixel Forge — PDF ⇄ Image Converter (Chrome Extension)

A no-nonsense Chrome extension that converts PDFs to image bundles (PNG / JPEG, neatly zipped) and stitches images back into a clean, page-ordered PDF — **100% offline, in your browser**.

## Install (Developer mode)

1. Download the bundle: `pixel-forge-extension.zip`
2. Unzip it anywhere
3. Open `chrome://extensions`
4. Enable **Developer mode** (top-right)
5. Click **Load unpacked** → pick the unzipped `extension/` folder
6. Pin **Pixel Forge** to your toolbar

## Two surfaces

- **Popup** — one-shot conversions (toolbar icon)
- **Workspace tab** — drag-drop, batch jobs, page ranges, image reordering (top-right ↗ icon in the popup)

## Privacy

- No network calls
- No host permissions
- No analytics
- Conversion runs locally with `pdf.js`, `jsPDF`, `JSZip`

## Build / pack the .zip

```
cd /app
zip -rq frontend/public/extension/pixel-forge-extension.zip extension
```
