import {
  pdfToImagesZip,
  imagesToPdf,
  downloadBlob,
  basename,
} from "./converter.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

let pdfBuffer = null;
let pdfName = "document";
let imageFiles = [];

// Mode switching
$$(".pf-mode").forEach((btn) => {
  btn.addEventListener("click", () => {
    $$(".pf-mode").forEach((b) => b.classList.toggle("active", b === btn));
    const mode = btn.dataset.mode;
    $("#panel-pdf2img").hidden = mode !== "pdf2img";
    $("#panel-img2pdf").hidden = mode !== "img2pdf";
  });
});

// Open full tab
$("#open-tab").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("tab.html") });
});

// PDF dropzone
const dropPdf = $("#drop-pdf");
const filePdf = $("#file-pdf");
dropPdf.addEventListener("click", () => filePdf.click());
filePdf.addEventListener("change", (e) => handlePdf(e.target.files?.[0]));
attachDnd(dropPdf, (files) => {
  const f = Array.from(files).find((x) => x.type === "application/pdf" || x.name.toLowerCase().endsWith(".pdf"));
  if (f) handlePdf(f);
});

async function handlePdf(file) {
  if (!file) return;
  pdfName = basename(file.name);
  pdfBuffer = await file.arrayBuffer();
  $("#btn-convert-pdf").disabled = false;
  $(".pf-drop-title", dropPdf).textContent = file.name;
  $(".pf-drop-sub", dropPdf).textContent = `${(file.size / 1024 / 1024).toFixed(2)} MB · ready`;
}

$("#btn-convert-pdf").addEventListener("click", async () => {
  if (!pdfBuffer) return;
  const fmt = $("#img-format").value;
  const scale = parseFloat($("#img-scale").value);
  const prog = $("#prog-pdf");
  const bar = $(".pf-progress-bar > span", prog);
  const lbl = $(".pf-progress-label", prog);
  prog.hidden = false;
  $("#btn-convert-pdf").disabled = true;
  try {
    const { blob, fileName, count } = await pdfToImagesZip({
      arrayBuffer: pdfBuffer.slice(0),
      baseName: pdfName,
      format: fmt,
      scale,
      onProgress: ({ done, total, zipping, percent }) => {
        const pct = zipping ? 80 + (percent || 0) * 0.2 : (done / total) * 80;
        bar.style.width = `${Math.min(100, pct)}%`;
        lbl.textContent = zipping ? `Zipping ${Math.round(percent || 0)}%…` : `Rendering ${done}/${total}`;
      },
    });
    bar.style.width = "100%";
    lbl.textContent = `Done — ${count} images`;
    downloadBlob(blob, fileName);
  } catch (err) {
    lbl.textContent = `Error: ${err.message || err}`;
  } finally {
    $("#btn-convert-pdf").disabled = false;
  }
});

// IMG dropzone
const dropImg = $("#drop-img");
const fileImg = $("#file-img");
dropImg.addEventListener("click", () => fileImg.click());
fileImg.addEventListener("change", (e) => addImages(e.target.files));
attachDnd(dropImg, addImages);

function addImages(files) {
  for (const f of files) {
    if (!f.type.startsWith("image/")) continue;
    imageFiles.push(f);
  }
  renderImageList();
}

function renderImageList() {
  const list = $("#img-list");
  list.innerHTML = "";
  imageFiles.forEach((f, idx) => {
    const li = document.createElement("li");
    li.innerHTML = `<span>${idx + 1}. ${f.name}</span><button class="rm" data-i="${idx}">×</button>`;
    list.appendChild(li);
  });
  list.querySelectorAll(".rm").forEach((b) =>
    b.addEventListener("click", (e) => {
      const i = parseInt(e.target.dataset.i, 10);
      imageFiles.splice(i, 1);
      renderImageList();
    }),
  );
  $("#btn-convert-img").disabled = imageFiles.length === 0;
}

$("#btn-convert-img").addEventListener("click", async () => {
  if (!imageFiles.length) return;
  const pageSize = $("#pdf-size").value;
  const orient = $("#pdf-orient").value;
  const prog = $("#prog-img");
  const bar = $(".pf-progress-bar > span", prog);
  const lbl = $(".pf-progress-label", prog);
  prog.hidden = false;
  $("#btn-convert-img").disabled = true;
  try {
    const { blob, fileName, count } = await imagesToPdf({
      files: imageFiles,
      pageSize,
      orientation: orient,
      margin: 0,
      fileName: "pixel-forge.pdf",
      onProgress: ({ done, total }) => {
        bar.style.width = `${(done / total) * 100}%`;
        lbl.textContent = `Adding ${done}/${total}`;
      },
    });
    bar.style.width = "100%";
    lbl.textContent = `Done — ${count} pages`;
    downloadBlob(blob, fileName);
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
