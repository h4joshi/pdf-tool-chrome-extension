// Pixel Forge — shared converter utilities (pdf.js + jsPDF + JSZip)

const PDFJS_URL = chrome.runtime.getURL("libs/pdf.min.mjs");
const PDFJS_WORKER_URL = chrome.runtime.getURL("libs/pdf.worker.min.mjs");

let _pdfjs = null;
async function loadPdfJs() {
  if (_pdfjs) return _pdfjs;
  const mod = await import(PDFJS_URL);
  mod.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
  _pdfjs = mod;
  return mod;
}

export function parsePageRange(input, total) {
  if (!input || !input.trim()) return Array.from({ length: total }, (_, i) => i + 1);
  const result = new Set();
  for (const part of input.split(",")) {
    const seg = part.trim();
    if (!seg) continue;
    if (seg.includes("-")) {
      const [a, b] = seg.split("-").map((s) => parseInt(s.trim(), 10));
      if (Number.isFinite(a) && Number.isFinite(b)) {
        const lo = Math.max(1, Math.min(a, b));
        const hi = Math.min(total, Math.max(a, b));
        for (let i = lo; i <= hi; i++) result.add(i);
      }
    } else {
      const n = parseInt(seg, 10);
      if (Number.isFinite(n) && n >= 1 && n <= total) result.add(n);
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

export async function loadPdfDocument(arrayBuffer) {
  const pdfjs = await loadPdfJs();
  const loading = pdfjs.getDocument({ data: arrayBuffer });
  return await loading.promise;
}

export async function renderPdfPageToCanvas(pdf, pageNum, scale = 1.5) {
  const page = await pdf.getPage(pageNum);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d");
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

export function canvasToBlob(canvas, format = "png", quality = 0.92) {
  const mime = format === "jpeg" ? "image/jpeg" : "image/png";
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Failed to encode image from rendered canvas."));
        return;
      }
      resolve(blob);
    }, mime, quality),
  );
}

export async function pdfToImagesZip({
  arrayBuffer,
  baseName = "document",
  format = "png",
  scale = 1.5,
  pageRange = "",
  onProgress,
}) {
  const pdf = await loadPdfDocument(arrayBuffer);
  const pages = parsePageRange(pageRange, pdf.numPages);
  if (!pages.length) {
    throw new Error("No valid pages selected. Use values like 1-3,5 or leave blank for all pages.");
  }
  const zip = new JSZip();
  const folder = zip.folder(baseName);
  const ext = format === "jpeg" ? "jpg" : "png";

  for (let i = 0; i < pages.length; i++) {
    const pageNum = pages[i];
    const canvas = await renderPdfPageToCanvas(pdf, pageNum, scale);
    const blob = await canvasToBlob(canvas, format);
    const padded = String(pageNum).padStart(String(pdf.numPages).length, "0");
    folder.file(`${baseName}-page-${padded}.${ext}`, blob);
    onProgress?.({ done: i + 1, total: pages.length, page: pageNum });
  }

  const zipBlob = await zip.generateAsync({ type: "blob" }, (m) => {
    onProgress?.({ done: pages.length, total: pages.length, zipping: true, percent: m.percent });
  });
  return { blob: zipBlob, fileName: `${baseName}-images.zip`, count: pages.length };
}

function loadImageBitmap(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

function imageToDataUrl(img, mime = "image/jpeg", quality = 0.92) {
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext("2d").drawImage(img, 0, 0);
  return canvas.toDataURL(mime, quality);
}

const PAGE_SIZES_MM = { a4: [210, 297], letter: [216, 279] };

export async function imagesToPdf({
  files,
  pageSize = "a4",
  orientation = "p",
  margin = 0,
  fileName = "merged.pdf",
  onProgress,
}) {
  const { jsPDF } = window.jspdf;
  let doc = null;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const img = await loadImageBitmap(file);
    const mime = file.type === "image/png" ? "image/png" : "image/jpeg";
    const dataUrl = imageToDataUrl(img, mime, 0.92);
    const fmt = mime === "image/png" ? "PNG" : "JPEG";

    let pageWmm, pageHmm, drawWmm, drawHmm, x, y;

    if (pageSize === "fit") {
      const pxToMm = 25.4 / 96;
      pageWmm = Math.max(10, img.naturalWidth * pxToMm);
      pageHmm = Math.max(10, img.naturalHeight * pxToMm);
      const orient = pageWmm > pageHmm ? "l" : "p";
      if (i === 0) doc = new jsPDF({ orientation: orient, unit: "mm", format: [pageWmm, pageHmm] });
      else doc.addPage([pageWmm, pageHmm], orient);
      drawWmm = pageWmm; drawHmm = pageHmm; x = 0; y = 0;
    } else {
      const [w, h] = PAGE_SIZES_MM[pageSize] || PAGE_SIZES_MM.a4;
      pageWmm = orientation === "l" ? h : w;
      pageHmm = orientation === "l" ? w : h;
      if (i === 0) doc = new jsPDF({ orientation, unit: "mm", format: pageSize });
      else doc.addPage(pageSize, orientation);

      const availW = pageWmm - margin * 2;
      const availH = pageHmm - margin * 2;
      const ratio = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
      drawWmm = img.naturalWidth * ratio;
      drawHmm = img.naturalHeight * ratio;
      x = (pageWmm - drawWmm) / 2;
      y = (pageHmm - drawHmm) / 2;
    }

    doc.addImage(dataUrl, fmt, x, y, drawWmm, drawHmm, undefined, "FAST");
    onProgress?.({ done: i + 1, total: files.length });
  }

  const blob = doc.output("blob");
  const finalName = fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`;
  return { blob, fileName: finalName, count: files.length };
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  // Prefer chrome.downloads for explicit save dialog
  if (typeof chrome !== "undefined" && chrome.downloads?.download) {
    chrome.downloads.download({ url, filename: fileName, saveAs: true }, () => {
      // chrome retains url until done; revoke later
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    });
    return;
  }
  const a = document.createElement("a");
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function basename(name) {
  return name.replace(/\.[^.]+$/, "").replace(/[^\w\-. ]+/g, "_") || "document";
}
