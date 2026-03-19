const selectBtn = document.getElementById("selectBtn");
const selectFolderBtn = document.getElementById("selectFolderBtn");
const outputBtn = document.getElementById("outputBtn");
const saveBtn = document.getElementById("saveBtn");
const fileList = document.getElementById("fileList");
const statusText = document.getElementById("statusText");
const outputPathLabel = document.getElementById("outputPathLabel");
const canvasWrap = document.getElementById("canvasWrap");
const canvas = document.getElementById("previewCanvas");
const ctx = canvas.getContext("2d");

const qualityInput = document.getElementById("qualityInput");
const preserveNameCheckbox = document.getElementById("preserveNameCheckbox");
const leftInput = document.getElementById("leftInput");
const topInput = document.getElementById("topInput");
const rightInput = document.getElementById("rightInput");
const bottomInput = document.getElementById("bottomInput");

let selectedFiles = [];
let outputDir = null;
let activePreviewFile = null;
const cropsByFile = {};
let preview = {
  image: null,
  displayX: 0,
  displayY: 0,
  displayW: 0,
  displayH: 0,
  scaleX: 1,
  scaleY: 1,
};

let dragStart = null;
let dragCurrent = null;

function resizeCanvasToContainer() {
  if (!canvasWrap) {
    return;
  }
  const rect = canvasWrap.getBoundingClientRect();
  const styles = window.getComputedStyle(canvasWrap);
  const horizontalPadding = Number.parseFloat(styles.paddingLeft) + Number.parseFloat(styles.paddingRight);
  const verticalPadding = Number.parseFloat(styles.paddingTop) + Number.parseFloat(styles.paddingBottom);
  const measuredWidth = Math.floor(rect.width - horizontalPadding);
  const measuredHeight = Math.floor(rect.height - verticalPadding);
  const fallbackWidth = Math.max(320, Math.floor(window.innerWidth * 0.55));
  const fallbackHeight = Math.max(240, Math.floor(window.innerHeight * 0.55));

  const nextWidth = measuredWidth > 0 ? measuredWidth : fallbackWidth;
  const nextHeight = measuredHeight > 0 ? measuredHeight : fallbackHeight;

  if (canvas.width === nextWidth && canvas.height === nextHeight) {
    return;
  }
  canvas.width = nextWidth;
  canvas.height = nextHeight;
  renderPreview();
}

function filePathToImageSrc(filePath) {
  return encodeURI(`file://${filePath}`);
}

function setStatus(message, isError = false) {
  statusText.textContent = message;
  statusText.style.color = isError ? "#ff9f9f" : "#b8f7c9";
}

function parseNullableInt(value) {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = String(value).trim();
  if (trimmed === "") {
    return null;
  }
  const n = Number.parseInt(trimmed, 10);
  return Number.isFinite(n) ? n : null;
}

function toInt(value, fallback = 0) {
  const n = Number.parseInt(String(value), 10);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeRect(rect) {
  if (!rect) {
    return null;
  }
  return {
    left: Math.min(rect.left, rect.right),
    top: Math.min(rect.top, rect.bottom),
    right: Math.max(rect.left, rect.right),
    bottom: Math.max(rect.top, rect.bottom),
  };
}

function getRectFromInputs() {
  const left = parseNullableInt(leftInput.value);
  const top = parseNullableInt(topInput.value);
  const right = parseNullableInt(rightInput.value);
  const bottom = parseNullableInt(bottomInput.value);
  if (left === null || top === null || right === null || bottom === null) {
    return null;
  }
  return normalizeRect({ left, top, right, bottom });
}

function rectIsValid(rect) {
  return Boolean(rect) && rect.right > rect.left && rect.bottom > rect.top;
}

function clampRectToImage(rect) {
  if (!rect || !preview.image) {
    return rect;
  }
  const width = preview.image.naturalWidth;
  const height = preview.image.naturalHeight;
  return {
    left: Math.max(0, Math.min(rect.left, width - 1)),
    top: Math.max(0, Math.min(rect.top, height - 1)),
    right: Math.max(1, Math.min(rect.right, width)),
    bottom: Math.max(1, Math.min(rect.bottom, height)),
  };
}

function setInputsFromRect(rect) {
  if (!rect) {
    leftInput.value = "";
    topInput.value = "";
    rightInput.value = "";
    bottomInput.value = "";
    return;
  }
  leftInput.value = String(rect.left);
  topInput.value = String(rect.top);
  rightInput.value = String(rect.right);
  bottomInput.value = String(rect.bottom);
}

function renderPreview() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!preview.image) {
    return;
  }

  const maxW = canvas.width - 20;
  const maxH = canvas.height - 20;
  const ratio = Math.min(maxW / preview.image.naturalWidth, maxH / preview.image.naturalHeight, 1);
  const w = Math.floor(preview.image.naturalWidth * ratio);
  const h = Math.floor(preview.image.naturalHeight * ratio);
  const x = Math.floor((canvas.width - w) / 2);
  const y = Math.floor((canvas.height - h) / 2);

  preview.displayX = x;
  preview.displayY = y;
  preview.displayW = w;
  preview.displayH = h;
  preview.scaleX = preview.image.naturalWidth / w;
  preview.scaleY = preview.image.naturalHeight / h;

  ctx.drawImage(preview.image, x, y, w, h);

  const rect = clampRectToImage(getRectFromInputs());
  if (rectIsValid(rect)) {
    const rx = x + rect.left / preview.scaleX;
    const ry = y + rect.top / preview.scaleY;
    const rw = (rect.right - rect.left) / preview.scaleX;
    const rh = (rect.bottom - rect.top) / preview.scaleY;
    ctx.strokeStyle = "#00ff84";
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);
  }
}

function drawFileList() {
  fileList.innerHTML = "";
  for (const filePath of selectedFiles) {
    const li = document.createElement("li");
    const hasCrop = Boolean(cropsByFile[filePath]);
    li.textContent = hasCrop ? `${filePath}  [cropped]` : filePath;
    li.classList.toggle("active", filePath === activePreviewFile);
    li.addEventListener("click", () => {
      storeActiveCropFromInputs({ requireValid: false });
      loadPreviewImage(filePath);
      setStatus(`Previewing: ${filePath}`);
    });
    fileList.appendChild(li);
  }
}

function mergeUniqueFiles(existing, incoming) {
  const seen = new Set(existing);
  const merged = [...existing];
  for (const filePath of incoming) {
    if (!seen.has(filePath)) {
      seen.add(filePath);
      merged.push(filePath);
    }
  }
  return merged;
}

function storeActiveCropFromInputs({ requireValid }) {
  if (!activePreviewFile || !preview.image) {
    return true;
  }
  const rect = clampRectToImage(getRectFromInputs());
  if (!rect) {
    if (requireValid) {
      setStatus("Draw a crop box or enter all crop values first.", true);
      return false;
    }
    return true;
  }
  if (!rectIsValid(rect)) {
    setStatus("Crop rectangle must have positive width and height.", true);
    return false;
  }
  cropsByFile[activePreviewFile] = rect;
  drawFileList();
  return true;
}

function loadPreviewImage(filePath) {
  const image = new Image();
  image.onload = () => {
    preview.image = image;
    activePreviewFile = filePath;
    setInputsFromRect(cropsByFile[filePath] || null);
    drawFileList();
    resizeCanvasToContainer();
    renderPreview();
  };
  image.onerror = () => {
    setStatus(`Failed to load preview image: ${filePath}`, true);
  };
  image.src = filePathToImageSrc(filePath);
}

function moveToNextImage() {
  if (!activePreviewFile) {
    return;
  }
  const idx = selectedFiles.indexOf(activePreviewFile);
  if (idx < 0 || idx >= selectedFiles.length - 1) {
    setStatus("Crop saved. This is the last image.");
    return;
  }
  const next = selectedFiles[idx + 1];
  loadPreviewImage(next);
  if (!cropsByFile[next]) {
    setStatus("Crop saved. Moved to next image (no crop set yet).");
  } else {
    setStatus("Crop saved. Moved to next image.");
  }
}

function updateInputsFromCanvasDrag(start, end) {
  if (!preview.image) {
    return;
  }
  const minX = Math.min(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  const maxX = Math.max(start.x, end.x);
  const maxY = Math.max(start.y, end.y);

  const clampedMinX = Math.max(preview.displayX, Math.min(minX, preview.displayX + preview.displayW));
  const clampedMinY = Math.max(preview.displayY, Math.min(minY, preview.displayY + preview.displayH));
  const clampedMaxX = Math.max(preview.displayX, Math.min(maxX, preview.displayX + preview.displayW));
  const clampedMaxY = Math.max(preview.displayY, Math.min(maxY, preview.displayY + preview.displayH));

  const left = Math.floor((clampedMinX - preview.displayX) * preview.scaleX);
  const top = Math.floor((clampedMinY - preview.displayY) * preview.scaleY);
  const right = Math.floor((clampedMaxX - preview.displayX) * preview.scaleX);
  const bottom = Math.floor((clampedMaxY - preview.displayY) * preview.scaleY);

  setInputsFromRect({ left, top, right, bottom });
}

canvas.addEventListener("mousedown", (event) => {
  if (!preview.image) {
    return;
  }
  dragStart = { x: event.offsetX, y: event.offsetY };
  dragCurrent = { x: event.offsetX, y: event.offsetY };
});

canvas.addEventListener("mousemove", (event) => {
  if (!dragStart) {
    return;
  }
  dragCurrent = { x: event.offsetX, y: event.offsetY };
  updateInputsFromCanvasDrag(dragStart, dragCurrent);
  renderPreview();
});

canvas.addEventListener("mouseup", () => {
  if (!dragStart || !dragCurrent) {
    dragStart = null;
    dragCurrent = null;
    return;
  }
  updateInputsFromCanvasDrag(dragStart, dragCurrent);
  dragStart = null;
  dragCurrent = null;
  renderPreview();
  setStatus("Crop area updated from preview.");
});

for (const input of [leftInput, topInput, rightInput, bottomInput]) {
  input.addEventListener("input", () => {
    const rect = clampRectToImage(getRectFromInputs());
    if (!rect) {
      setStatus("Enter crop values or drag on preview.");
    } else if (!rectIsValid(rect)) {
      setStatus("Crop rectangle must have positive width and height.", true);
    } else {
      setStatus("Crop rectangle updated.");
    }
    renderPreview();
  });
}

window.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") {
    return;
  }
  if (!activePreviewFile || selectedFiles.length === 0) {
    return;
  }
  event.preventDefault();
  const ok = storeActiveCropFromInputs({ requireValid: true });
  if (!ok) {
    return;
  }
  moveToNextImage();
});

selectBtn.addEventListener("click", async () => {
  const files = await window.cropperApi.selectJpgFiles();
  if (!files || files.length === 0) {
    return;
  }
  storeActiveCropFromInputs({ requireValid: false });
  selectedFiles = mergeUniqueFiles(selectedFiles, files);
  if (!activePreviewFile) {
    activePreviewFile = selectedFiles[0];
  }
  drawFileList();
  loadPreviewImage(activePreviewFile);
  setStatus(`Loaded ${selectedFiles.length} JPG file(s).`);
});

selectFolderBtn.addEventListener("click", async () => {
  const files = await window.cropperApi.selectJpgFolder();
  if (!files || files.length === 0) {
    setStatus("No JPG files found in selected folder.", true);
    return;
  }

  storeActiveCropFromInputs({ requireValid: false });
  selectedFiles = mergeUniqueFiles(selectedFiles, files);
  if (!activePreviewFile) {
    activePreviewFile = selectedFiles[0];
  }
  drawFileList();
  if (!preview.image) {
    loadPreviewImage(activePreviewFile);
  } else {
    renderPreview();
  }
  setStatus(`Added ${files.length} JPG file(s) from folder. Total: ${selectedFiles.length}.`);
});

outputBtn.addEventListener("click", async () => {
  const dir = await window.cropperApi.selectOutputDirectory();
  if (!dir) {
    return;
  }
  outputDir = dir;
  outputPathLabel.textContent = `Output folder: ${dir}`;
  setStatus("Output directory selected.");
});

saveBtn.addEventListener("click", async () => {
  if (selectedFiles.length === 0) {
    setStatus("Select at least one JPG file.", true);
    return;
  }
  if (!outputDir) {
    setStatus("Choose an output folder first.", true);
    return;
  }
  const quality = Math.max(70, Math.min(100, toInt(qualityInput.value, 92)));
  const savedCurrent = storeActiveCropFromInputs({ requireValid: false });
  if (!savedCurrent) {
    return;
  }

  const missing = selectedFiles.filter((filePath) => !cropsByFile[filePath]);
  if (missing.length > 0) {
    setStatus(`Missing crop for ${missing.length} image(s). Crop each image and press Enter.`, true);
    return;
  }

  try {
    const outputs = await window.cropperApi.bulkCropSave({
      files: selectedFiles,
      outputDir,
      quality,
      preserveOriginalName: preserveNameCheckbox.checked,
      cropsByFile,
    });
    setStatus(`Saved ${outputs.length} cropped JPG file(s).`);
  } catch (error) {
    setStatus(`Bulk save failed: ${error.message || String(error)}`, true);
  }
});

window.addEventListener("resize", resizeCanvasToContainer);
if (typeof ResizeObserver !== "undefined" && canvasWrap) {
  const observer = new ResizeObserver(() => {
    resizeCanvasToContainer();
  });
  observer.observe(canvasWrap);
}
resizeCanvasToContainer();
window.addEventListener("load", () => {
  resizeCanvasToContainer();
});
