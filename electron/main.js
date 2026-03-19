const path = require("path");
const fs = require("fs/promises");
const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const sharp = require("sharp");

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 820,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

ipcMain.handle("select-jpg-files", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "JPG images", extensions: ["jpg", "jpeg", "JPG", "JPEG"] }],
  });

  if (result.canceled) {
    return [];
  }

  return result.filePaths;
});

async function collectJpgFilesFromDirectory(rootDir) {
  const output = [];
  const stack = [rootDir];
  const jpgExtensions = new Set([".jpg", ".jpeg"]);

  while (stack.length > 0) {
    const currentDir = stack.pop();
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
        continue;
      }
      if (!entry.isFile()) {
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (jpgExtensions.has(ext)) {
        output.push(fullPath);
      }
    }
  }

  output.sort((a, b) => a.localeCompare(b));
  return output;
}

ipcMain.handle("select-jpg-folder", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openDirectory"],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return [];
  }

  const folderPath = result.filePaths[0];
  const files = await collectJpgFilesFromDirectory(folderPath);
  return files;
});

ipcMain.handle("select-output-directory", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openDirectory"],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  return result.filePaths[0];
});

ipcMain.handle("bulk-crop-save", async (_event, payload) => {
  const { files, outputDir, quality, preserveOriginalName, cropsByFile } = payload;
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("No files selected.");
  }
  if (!outputDir) {
    throw new Error("No output directory selected.");
  }

  const q = Number.isFinite(quality) ? Math.max(70, Math.min(100, quality)) : 92;
  const out = [];
  const usedNames = new Set();

  const reserveUniqueName = (preferredName) => {
    const parsed = path.parse(preferredName);
    let candidate = preferredName;
    let counter = 2;
    while (usedNames.has(candidate)) {
      candidate = `${parsed.name}_${counter}${parsed.ext}`;
      counter += 1;
    }
    usedNames.add(candidate);
    return candidate;
  };

  // Save in reverse processing order so timestamp-sorted views match source list order.
  for (const filePath of [...files].reverse()) {
    const image = sharp(filePath);
    const metadata = await image.metadata();
    const width = metadata.width || 0;
    const height = metadata.height || 0;
    if (width <= 0 || height <= 0) {
      throw new Error(`Cannot read dimensions for file: ${filePath}`);
    }

    const sourceRect = cropsByFile && cropsByFile[filePath];
    if (!sourceRect) {
      throw new Error(`Missing crop rectangle for file: ${filePath}`);
    }

    const left = Math.max(0, Math.min(Math.floor(sourceRect.left), width - 1));
    const top = Math.max(0, Math.min(Math.floor(sourceRect.top), height - 1));
    const right = Math.max(1, Math.min(Math.floor(sourceRect.right), width));
    const bottom = Math.max(1, Math.min(Math.floor(sourceRect.bottom), height));
    const extractWidth = right - left;
    const extractHeight = bottom - top;

    if (extractWidth <= 0 || extractHeight <= 0) {
      throw new Error("Invalid crop rectangle after clamping.");
    }

    const parsed = path.parse(filePath);
    const preferredName = preserveOriginalName ? parsed.base : `cropped_${parsed.name}.jpg`;
    const outputName = reserveUniqueName(preferredName);
    const outputPath = path.join(outputDir, outputName);
    await image
      .extract({ left, top, width: extractWidth, height: extractHeight })
      .jpeg({ quality: q })
      .toFile(outputPath);
    out.push(outputPath);
  }

  return out;
});
