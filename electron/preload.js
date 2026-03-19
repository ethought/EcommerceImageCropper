const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("cropperApi", {
  selectJpgFiles: () => ipcRenderer.invoke("select-jpg-files"),
  selectJpgFolder: () => ipcRenderer.invoke("select-jpg-folder"),
  selectOutputDirectory: () => ipcRenderer.invoke("select-output-directory"),
  bulkCropSave: (payload) => ipcRenderer.invoke("bulk-crop-save", payload),
});
