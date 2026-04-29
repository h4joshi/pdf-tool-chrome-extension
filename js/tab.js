import {
  loadPdfDocument,
  renderPdfPageToCanvas,
  pdfToImagesZip,
  imagesToPdf,
  downloadBlob,
  basename,
} from "./converter.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const state = {
  pdfBuffer: null,
  pdfName: "document",
  pdfDoc: null,
  format: "png",
  scale: 1.5,
  imageFiles: [], // {file, url, id}
  pageSize: "a4",
  orient: "p",
};

// Tabs
$$(".tab").forEach((t) =>
  t.addEventListener("click", () => {
    $$(".tab").forEach((x) => x.classList.toggle("active", x === t));
    const m = t.dataset.mode;
    $("#stage-pdf2img").hidden = m !== "pdf2img";
    $("#stage-img2pdf").hidden = m !== "img2pdf";
  }),
);

// ============ PDF -> IMG ============
const dropPdf = $("#drop-pdf");
const filePdf = $("#file-pdf");
dropPdf.addEventListener("click", () => filePdf.click());
filePdf.addEventListener("change", (e) => handlePdf(e.target.files?.[0]));
attachDnd(dropPdf, (files) => {
  const f = Array.from(files).find(
    (x) => x.type === "application/pdf" || x.name.toLowerCase().endsWith(".pdf"),
  );
  if (f) handlePdf(f);
});

// Format / scale segmented
$$('#stage-pdf2img .seg-btn[data-fmt]').forEach((b) =>
  b.addEventListener("click", () => {
    $$('#stage-pdf2img .seg-btn[data-fmt]').forEach((x) => x.classList.toggle("active", x === b));
    state.format = b.dataset.fmt;
  }),
);
$$('#stage-pdf2img .seg-btn[data-scale]').forEach((b) =>
  b.addEventListener("click", () => {
    $$('#stage-pdf2img .seg-btn[data-scale]').forEach((x) => x.classList.toggle("active", x === b));
    state.scale = parseFloat(b.dataset.scale);
  }),
);

async function handlePdf(file) {
  if (!file) return;
  state.pdfName = basename(file.name);
  state.pdfBuffer = await file.arrayBuffer();
  state.pdfDoc = await loadPdfDocument(state.pdfBuffer.slice(0));

  $("#pdf-meta").hidden = false;
  $("#pdf-name").textContent = file.name;
  $("#pdf-pages").textContent = String(state.pdfDoc.numPages);
  $("#pdf-size-meta").textContent = `${(file.size / 1024 / 1024).toFixed(2)} MB`;
  $("#preview-count").textContent = `${state.pdfDoc.numPages} pages`;

  $("#btn-convert-pdf").disabled = false;
  $(".dz-title", dropPdf).textContent = file.name;
  $(".dz-sub", dropPdf).textContent = `${(file.size / 1024 / 1024).toFixed(2)} MB · ready`;

  await renderPdfThumbs();
}

async function renderPdfThumbs() {
  const grid = $("#pdf-preview");
  grid.innerHTML = "";
  const max = Math.min(state.pdfDoc.numPages, 60);
  for (let i = 1; i <= max; i++) {
    const tile = document.createElement("div");
    tile.className = "tile";
    tile.innerHTML = `<span class="badge">${i}</span>`;
    grid.appendChild(tile);
    const canvas = await renderPdfPageToCanvas(state.pdfDoc, i, 0.4);
    tile.appendChild(canvas);
  }
  if (state.pdfDoc.numPages > 60) {
    const more = document.createElement("div");
    more.className = "tile";
    more.style.cursor = "default";
    more.innerHTML = `<span class="badge">+${state.pdfDoc.numPages - 60}</span><div style="color:var(--ink-mute);font-size:11px;text-align:center;padding:12px">${state.pdfDoc.numPages - 60} more pages will be exported</div>`;
    grid.appendChild(more);
  }
}

$("#btn-convert-pdf").addEventListener("click", async () => {
  if (!state.pdfBuffer) return;
  const range = $("#page-range").value;
  const prog = $("#prog-pdf");
  const bar = $(".bar > span", prog);
  const lbl = $("#prog-pdf-label");
  prog.hidden = false;
  $("#btn-convert-pdf").disabled = true;
  try {
    const { blob, fileName, count } = await pdfToImagesZip({
      arrayBuffer: state.pdfBuffer.slice(0),
      baseName: state.pdfName,
      format: state.format,
      scale: state.scale,
      pageRange: range,
      onProgress: ({ done, total, zipping, percent }) => {
        const pct = zipping ? 80 + (percent || 0) * 0.2 : (done / total) * 80;
        bar.style.width = `${Math.min(100, pct)}%`;
        lbl.textContent = zipping
          ? `Zipping ${Math.round(percent || 0)}%…`
          : `Rendering ${done}/${total}`;
      },
    });
    bar.style.width = "100%";
    lbl.textContent = `Done — ${count} images packaged`;
    downloadBlob(blob, fileName);
  } catch (err) {
    lbl.textContent = `Error: ${err.message || err}`;
  } finally {
    $("#btn-convert-pdf").disabled = false;
  }
});

// ============ IMG -> PDF ============
const dropImg = $("#drop-img");
const fileImg = $("#file-img");
dropImg.addEventListener("click", () => fileImg.click());
fileImg.addEventListener("change", (e) => addImages(e.target.files));
attachDnd(dropImg, addImages);

$$('#stage-img2pdf .seg-btn[data-pdfsize]').forEach((b) =>
  b.addEventListener("click", () => {
    $$('#stage-img2pdf .seg-btn[data-pdfsize]').forEach((x) => x.classList.toggle("active", x === b));
    state.pageSize = b.dataset.pdfsize;
  }),
);
$$('#stage-img2pdf .seg-btn[data-orient]').forEach((b) =>
  b.addEventListener("click", () => {
    $$('#stage-img2pdf .seg-btn[data-orient]').forEach((x) => x.classList.toggle("active", x === b));
    state.orient = b.dataset.orient;
  }),
);

let _id = 0;
function addImages(files) {
  for (const f of files) {
    if (!f.type.startsWith("image/")) continue;
    state.imageFiles.push({ id: ++_id, file: f, url: URL.createObjectURL(f) });
  }
  renderImageGrid();
}

$("#clear-imgs").addEventListener("click", () => {
  state.imageFiles.forEach((it) => URL.revokeObjectURL(it.url));
  state.imageFiles = [];
  renderImageGrid();
});

function renderImageGrid() {
  const grid = $("#img-grid");
  grid.innerHTML = "";
  $("#img-count").textContent = `${state.imageFiles.length} images`;
  $("#btn-convert-img").disabled = state.imageFiles.length === 0;

  if (state.imageFiles.length === 0) {
    grid.innerHTML = `<div class="empty"><div class="empty-mark"></div><p>Drop images on the left. Drag tiles to reorder.</p></div>`;
    return;
  }

  state.imageFiles.forEach((it, idx) => {
    const tile = document.createElement("div");
    tile.className = "tile";
    tile.draggable = true;
    tile.dataset.id = it.id;
    tile.innerHTML = `
      <span class="badge">${idx + 1}</span>
      <button class="rm-tile" title="Remove">×</button>
      <img src="${it.url}" alt="" />`;
    tile.querySelector(".rm-tile").addEventListener("click", (ev) => {
      ev.stopPropagation();
      URL.revokeObjectURL(it.url);
      state.imageFiles = state.imageFiles.filter((x) => x.id !== it.id);
      renderImageGrid();
    });
    attachReorder(tile);
    grid.appendChild(tile);
  });
}

let _dragId = null;
function attachReorder(tile) {
  tile.addEventListener("dragstart", (e) => {
    _dragId = tile.dataset.id;
    tile.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
  });
  tile.addEventListener("dragend", () => {
    tile.classList.remove("dragging");
    _dragId = null;
  });
  tile.addEventListener("dragover", (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  });
  tile.addEventListener("drop", (e) => {
    e.preventDefault();
    if (!_dragId || _dragId === tile.dataset.id) return;
    const fromId = Number(_dragId);
    const toId = Number(tile.dataset.id);
    const fromIdx = state.imageFiles.findIndex((x) => x.id === fromId);
    const toIdx = state.imageFiles.findIndex((x) => x.id === toId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [item] = state.imageFiles.splice(fromIdx, 1);
    state.imageFiles.splice(toIdx, 0, item);
    renderImageGrid();
  });
}

$("#btn-convert-img").addEventListener("click", async () => {
  if (!state.imageFiles.length) return;
  const margin = parseFloat($("#margin").value) || 0;
  const customName = ($("#pdf-name-input").value || "").trim();
  const fileName = customName || "pixel-forge.pdf";
  const prog = $("#prog-img");
  const bar = $(".bar > span", prog);
  const lbl = $("#prog-img-label");
  prog.hidden = false;
  $("#btn-convert-img").disabled = true;
  try {
    const { blob, fileName: out, count } = await imagesToPdf({
      files: state.imageFiles.map((x) => x.file),
      pageSize: state.pageSize,
      orientation: state.orient,
      margin,
      fileName,
      onProgress: ({ done, total }) => {
        bar.style.width = `${(done / total) * 95}%`;
        lbl.textContent = `Adding ${done}/${total}`;
      },
    });
    bar.style.width = "100%";
    lbl.textContent = `Done — ${count} pages`;
    downloadBlob(blob, out);
  } catch (err) {
    lbl.textContent = `Error: ${err.message || err}`;
  } finally {
    $("#btn-convert-img").disabled = false;
  }
});

function attachDnd(el, cb) {
  ["dragenter", "dragover"].forEach((e) =>
    el.addEventListener(e, (ev) => {
      ev.preventDefault();
      el.classList.add("dragging");
    }),
  );
  ["dragleave", "drop"].forEach((e) =>
    el.addEventListener(e, (ev) => {
      ev.preventDefault();
      el.classList.remove("dragging");
    }),
  );
  el.addEventListener("drop", (ev) => {
    if (ev.dataTransfer?.files?.length) cb(ev.dataTransfer.files);
  });
}
