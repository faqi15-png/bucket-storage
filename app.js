"use strict";

// Konfigurasi database dan data awal aplikasi.
const DB_NAME = "bucket-storage-pamulang";
const DB_VERSION = 1;
const DEFAULT_BUCKETS = [
  ["bucket-akademik", ["Data_Mahasiswa", "Data_Nilai", "Kartu_Rencana_Studi", "Transkrip_Nilai"]],
  ["bucket-dosen", ["Data_Dosen", "RPS", "Materi_Pengajaran"]],
  ["bucket-materi", ["Modul", "Slide_Presentasi", "Video_Pembelajaran"]],
  ["bucket-administrasi", ["Surat_Masuk", "Surat_Keluar", "Laporan_Keuangan"]],
  ["bucket-arsip", ["Arsip_2024", "Arsip_2025", "Arsip_2026"]]
];

let db;
let buckets = [];
let activeBucketId = null;
let activePath = "";
let allBucketsMode = false;

function createId() {
  return (globalThis.crypto && globalThis.crypto.randomUUID)
    ? globalThis.crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const el = {
  bucketList: document.getElementById("bucketList"),
  storageFooter: document.getElementById("storageFooter"),
  bucketTitle: document.getElementById("bucketTitle"),
  breadcrumb: document.getElementById("breadcrumb"),
  tableContainer: document.getElementById("tableContainer"),
  searchInput: document.getElementById("searchInput"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  searchStatus: document.getElementById("searchStatus"),
  dropzone: document.getElementById("dropzone"),
  dropText: document.getElementById("dropText"),
  workspace: document.getElementById("workspace"),
  allBucketsView: document.getElementById("allBucketsView"),
  bucketCards: document.getElementById("bucketCards"),
  allBucketsBtn: document.getElementById("allBucketsBtn"),
  modalBackdrop: document.getElementById("modalBackdrop"),
  modalTitle: document.getElementById("modalTitle"),
  modalBody: document.getElementById("modalBody"),
  modalError: document.getElementById("modalError"),
  modalConfirm: document.getElementById("modalConfirm"),
  modalCancel: document.getElementById("modalCancel")
};

// Membuka IndexedDB dan membuat object store bila belum ada.
function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("IndexedDB tidak tersedia pada browser ini."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("buckets")) database.createObjectStore("buckets", { keyPath: "id" });
      if (!database.objectStoreNames.contains("folders")) {
        const store = database.createObjectStore("folders", { keyPath: "id" });
        store.createIndex("bucketId", "bucketId", { unique: false });
      }
      if (!database.objectStoreNames.contains("files")) {
        const store = database.createObjectStore("files", { keyPath: "id" });
        store.createIndex("bucketId", "bucketId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function storeRequest(storeName, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let request;
    try { request = action(store); } catch (error) { reject(error); return; }
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Transaksi dibatalkan."));
  });
}

async function getAll(storeName) {
  return storeRequest(storeName, "readonly", store => store.getAll());
}

async function putRecord(storeName, record) {
  return storeRequest(storeName, "readwrite", store => store.put(record));
}

async function deleteRecord(storeName, key) {
  return storeRequest(storeName, "readwrite", store => store.delete(key));
}

async function initializeData() {
  buckets = await getAll("buckets");
  if (buckets.length === 0) {
    for (const [name, folders] of DEFAULT_BUCKETS) {
      await putRecord("buckets", { id: createId(), name, createdAt: new Date().toISOString() });
      const bucket = (await getAll("buckets")).find(item => item.name === name);
      for (const folderName of folders) {
        await putRecord("folders", {
          id: createId(), bucketId: bucket.id, parentPath: "", name: folderName, createdAt: new Date().toISOString()
        });
      }
    }
  }
  buckets = await getAll("buckets");
  if (!activeBucketId && buckets.length) activeBucketId = buckets[0].id;
}

function activeBucket() {
  return buckets.find(bucket => bucket.id === activeBucketId) || null;
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  document.getElementById("toastContainer").appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

function formatSize(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value) {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

async function refreshBuckets() {
  buckets = await getAll("buckets");
  if (activeBucketId && !buckets.some(bucket => bucket.id === activeBucketId)) {
    activeBucketId = buckets[0]?.id || null;
    activePath = "";
  }
  if (!activeBucketId && buckets.length) {
    activeBucketId = buckets[0].id;
    activePath = "";
  }
  await renderSidebar();
  await renderWorkspace();
}

async function renderSidebar() {
  const files = await getAll("files");
  el.bucketList.innerHTML = "";
  for (const bucket of buckets) {
    const count = files.filter(file => file.bucketId === bucket.id).length;
    const button = document.createElement("button");
    button.className = `bucket-nav-item${!allBucketsMode && bucket.id === activeBucketId ? " active" : ""}`;
    button.innerHTML = `<span>${escapeHtml(bucket.name)}</span><span class="file-badge">${count}</span>`;
    button.onclick = () => openBucket(bucket.id);
    el.bucketList.appendChild(button);
  }
  const totalSize = files.reduce((sum, file) => sum + (Number(file.size) || 0), 0);
  el.storageFooter.textContent = `Total terpakai: ${formatSize(totalSize)} dari ${buckets.length} bucket`;
}

function openBucket(bucketId) {
  allBucketsMode = false;
  activeBucketId = bucketId;
  activePath = "";
  el.searchInput.value = "";
  el.clearSearchBtn.classList.remove("visible");
  el.allBucketsBtn.classList.remove("active");
  el.workspace.hidden = false;
  el.allBucketsView.hidden = true;
  renderSidebar();
  renderWorkspace();
}

async function renderWorkspace() {
  if (allBucketsMode) return;
  const bucket = activeBucket();
  if (!bucket) {
    el.bucketTitle.textContent = "Belum ada bucket";
    el.breadcrumb.innerHTML = "";
    el.dropText.textContent = "Buat bucket baru untuk mulai menyimpan file";
    el.tableContainer.innerHTML = '<div class="empty-state">Belum ada bucket. Buat bucket baru untuk memulai.</div>';
    el.searchStatus.hidden = true;
    return;
  }

  el.bucketTitle.textContent = bucket.name;
  el.dropText.textContent = `Seret file ke sini untuk mengunggah ke ${bucket.name}/${activePath ? activePath + "/" : ""}`;
  renderBreadcrumb();
  if (el.searchInput.value.trim()) await renderSearchResults();
  else await renderFolderContents();
}

function renderBreadcrumb() {
  const bucket = activeBucket();
  const parts = activePath ? activePath.split("/") : [];
  el.breadcrumb.innerHTML = "";
  const addButton = (text, path) => {
    const button = document.createElement("button");
    button.textContent = text;
    button.onclick = () => { activePath = path; el.searchInput.value = ""; el.clearSearchBtn.classList.remove("visible"); renderWorkspace(); };
    el.breadcrumb.appendChild(button);
  };
  addButton(bucket.name, "");
  let path = "";
  parts.forEach((part, index) => {
    el.breadcrumb.appendChild(document.createTextNode(" / "));
    path = path ? `${path}/${part}` : part;
    addButton(part, path);
  });
}

async function renderFolderContents() {
  el.searchStatus.hidden = true;
  const bucket = activeBucket();
  if (!bucket) return;
  const folders = (await getAll("folders")).filter(folder => folder.bucketId === bucket.id && folder.parentPath === activePath);
  const files = (await getAll("files")).filter(file => file.bucketId === bucket.id && file.parentPath === activePath);
  if (!folders.length && !files.length) {
    el.tableContainer.innerHTML = '<div class="empty-state">Folder ini kosong. Unggah file atau buat folder baru.</div>';
    return;
  }
  el.tableContainer.innerHTML = tableHtml(
    folders.sort((a,b) => a.name.localeCompare(b.name)).map(folder => folderRow(folder)),
    files.sort((a,b) => a.name.localeCompare(b.name)).map(file => fileRow(file))
  );
  bindTableActions();
}

function tableHtml(folderRows, fileRows) {
  return `<table>
    <thead><tr><th>Nama</th><th>Ukuran</th><th>Tanggal unggah</th><th>Aksi</th></tr></thead>
    <tbody>${folderRows.join("")}${fileRows.join("")}</tbody>
  </table>`;
}

function folderRow(folder) {
  return `<tr>
    <td><div class="name-cell"><span class="file-icon folder">DIR</span><button class="item-name folder-name" data-open-folder="${escapeHtml(folder.name)}">${escapeHtml(folder.name)}</button></div></td>
    <td>—</td><td>${formatDate(folder.createdAt)}</td>
    <td><button class="action-btn delete" data-delete-folder="${escapeHtml(folder.id)}">Hapus</button></td>
  </tr>`;
}

function fileRow(file) {
  const ext = getExtension(file.name).toUpperCase();
  return `<tr>
    <td><div class="name-cell"><span class="file-icon">${escapeHtml(ext || "FILE")}</span><span>${escapeHtml(file.name)}</span></div></td>
    <td>${formatSize(file.size)}</td><td>${formatDate(file.uploadedAt)}</td>
    <td><div class="actions"><button class="action-btn" data-download-file="${escapeHtml(file.id)}">Unduh</button><button class="action-btn delete" data-delete-file="${escapeHtml(file.id)}">Hapus</button></div></td>
  </tr>`;
}

function bindTableActions() {
  document.querySelectorAll("[data-open-folder]").forEach(button => button.onclick = () => {
    activePath = activePath ? `${activePath}/${button.dataset.openFolder}` : button.dataset.openFolder;
    renderWorkspace();
  });
  document.querySelectorAll("[data-delete-folder]").forEach(button => button.onclick = () => confirmDeleteFolder(button.dataset.deleteFolder));
  document.querySelectorAll("[data-download-file]").forEach(button => button.onclick = () => downloadFile(button.dataset.downloadFile));
  document.querySelectorAll("[data-delete-file]").forEach(button => button.onclick = () => confirmDeleteFile(button.dataset.deleteFile));
}

async function renderSearchResults() {
  const keyword = el.searchInput.value.trim();
  const bucket = activeBucket();
  el.searchStatus.hidden = false;
  if (!bucket) return;
  const folders = await getAll("folders");
  const files = await getAll("files");
  const lower = keyword.toLowerCase();
  const folderMatches = folders.filter(folder => folder.bucketId === bucket.id && folder.name.toLowerCase().includes(lower));
  const fileMatches = files.filter(file => file.bucketId === bucket.id && file.name.toLowerCase().includes(lower));
  const total = folderMatches.length + fileMatches.length;
  el.searchStatus.textContent = total ? `${total} hasil untuk '${keyword}'` : `Tidak ada hasil untuk '${keyword}'`;
  if (!total) {
    el.tableContainer.innerHTML = '<div class="empty-state">Tidak ada hasil yang cocok.</div>';
    return;
  }
  const rows = [];
  folderMatches.forEach(folder => {
    const location = folder.parentPath ? `${folder.parentPath}/${folder.name}` : folder.name;
    rows.push(`<tr><td><div class="name-cell"><span class="file-icon folder">DIR</span><button class="item-name folder-name" data-search-folder="${encodeURIComponent(location)}">${escapeHtml(folder.name)}</button></div><span class="location">${escapeHtml(bucket.name + "/" + location)}</span></td><td>—</td><td>—</td><td></td></tr>`);
  });
  fileMatches.forEach(file => {
    const location = file.parentPath ? `${file.parentPath}/${file.name}` : file.name;
    const ext = getExtension(file.name).toUpperCase();
    rows.push(`<tr><td><div class="name-cell"><span class="file-icon">${escapeHtml(ext)}</span><button class="item-name" data-search-file="${encodeURIComponent(file.parentPath)}">${escapeHtml(file.name)}</button></div><span class="location">${escapeHtml(bucket.name + "/" + location)}</span></td><td>${formatSize(file.size)}</td><td>${formatDate(file.uploadedAt)}</td><td><div class="actions"><button class="action-btn" data-download-file="${escapeHtml(file.id)}">Unduh</button><button class="action-btn delete" data-delete-file="${escapeHtml(file.id)}">Hapus</button></div></td></tr>`);
  });
  el.tableContainer.innerHTML = tableHtml([], rows);
  document.querySelectorAll("[data-search-folder]").forEach(button => button.onclick = () => {
    activePath = decodeURIComponent(button.dataset.searchFolder);
    el.searchInput.value = "";
    el.clearSearchBtn.classList.remove("visible");
    renderWorkspace();
  });
  document.querySelectorAll("[data-search-file]").forEach(button => button.onclick = () => {
    activePath = decodeURIComponent(button.dataset.searchFile);
    el.searchInput.value = "";
    el.clearSearchBtn.classList.remove("visible");
    renderWorkspace();
  });
  document.querySelectorAll("[data-download-file]").forEach(button => button.onclick = () => downloadFile(button.dataset.downloadFile));
  document.querySelectorAll("[data-delete-file]").forEach(button => button.onclick = () => confirmDeleteFile(button.dataset.deleteFile));
}

async function renderAllBuckets() {
  allBucketsMode = true;
  el.workspace.hidden = true;
  el.allBucketsView.hidden = false;
  el.allBucketsBtn.classList.add("active");
  document.querySelectorAll(".bucket-nav-item").forEach(item => item.classList.remove("active"));
  const folders = await getAll("folders");
  const files = await getAll("files");
  el.bucketCards.innerHTML = "";
  buckets.forEach(bucket => {
    const bucketFolders = folders.filter(folder => folder.bucketId === bucket.id);
    const bucketFiles = files.filter(file => file.bucketId === bucket.id);
    const size = bucketFiles.reduce((sum,file) => sum + (Number(file.size)||0),0);
    const card = document.createElement("button");
    card.className = "bucket-card";
    card.innerHTML = `<h3>${escapeHtml(bucket.name)}</h3><p>Jumlah folder: ${bucketFolders.length}<br>Jumlah file: ${bucketFiles.length}<br>Total ukuran: ${formatSize(size)}</p>`;
    card.onclick = () => openBucket(bucket.id);
    el.bucketCards.appendChild(card);
  });
  if (!buckets.length) el.bucketCards.innerHTML = '<div class="empty-state">Belum ada bucket.</div>';
}

// Modal sendiri digunakan untuk semua input dan konfirmasi.
let modalAction = null;
function openModal(title, bodyHtml, confirmText, action, confirmDanger = false) {
  el.modalTitle.textContent = title;
  el.modalBody.innerHTML = bodyHtml;
  el.modalError.hidden = true;
  el.modalError.textContent = "";
  el.modalConfirm.textContent = confirmText;
  el.modalConfirm.className = confirmDanger ? "primary-btn modal-confirm-danger" : "primary-btn";
  el.modalBackdrop.hidden = false;
  modalAction = action;
  const input = el.modalBody.querySelector("input");
  if (input) setTimeout(() => input.focus(), 0);
}

function closeModal() {
  el.modalBackdrop.hidden = true;
  modalAction = null;
}

el.modalCancel.onclick = closeModal;
el.modalConfirm.onclick = async () => {
  if (!modalAction) return;
  try {
    const result = await modalAction();
    if (result !== false) closeModal();
  } catch (error) {
    el.modalError.textContent = error.message || "Terjadi kesalahan.";
    el.modalError.hidden = false;
  }
};
el.modalBackdrop.addEventListener("click", event => { if (event.target === el.modalBackdrop) closeModal(); });

document.getElementById("createBucketBtn").onclick = () => openModal(
  "Buat bucket baru",
  '<input id="bucketNameInput" placeholder="nama-bucket" maxlength="63">',
  "Buat",
  async () => {
    const name = document.getElementById("bucketNameInput").value.trim();
    if (!name) throw new Error("Nama bucket wajib diisi.");
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error("Gunakan huruf kecil, angka, dan tanda hubung saja.");
    if (buckets.some(bucket => bucket.name === name)) throw new Error("Nama bucket sudah digunakan.");
    const record = { id: createId(), name, createdAt: new Date().toISOString() };
    await putRecord("buckets", record);
    activeBucketId = record.id;
    allBucketsMode = false;
    el.workspace.hidden = false;
    el.allBucketsView.hidden = true;
    await refreshBuckets();
    showToast(`Bucket ${name} berhasil dibuat.`);
  }
);

document.getElementById("createFolderBtn").onclick = () => {
  if (!activeBucket()) { showToast("Pilih bucket terlebih dahulu.", "error"); return; }
  openModal(
    "Buat folder baru",
    '<input id="folderNameInput" placeholder="Nama folder">',
    "Buat",
    async () => {
      const name = document.getElementById("folderNameInput").value.trim();
      if (!name) throw new Error("Nama folder wajib diisi.");
      if (name.includes("/")) throw new Error("Nama folder tidak boleh mengandung '/'.");
      const folders = await getAll("folders");
      if (folders.some(folder => folder.bucketId === activeBucketId && folder.parentPath === activePath && folder.name.toLowerCase() === name.toLowerCase())) {
        throw new Error("Folder dengan nama tersebut sudah ada di lokasi ini.");
      }
      await putRecord("folders", { id: createId(), bucketId: activeBucketId, parentPath: activePath, name, createdAt: new Date().toISOString() });
      await refreshBuckets();
      showToast(`Folder ${name} berhasil dibuat.`);
    }
  );
};

el.allBucketsBtn.onclick = renderAllBuckets;

document.getElementById("deleteBucketBtn").onclick = () => {
  const bucket = activeBucket();
  if (!bucket) { showToast("Tidak ada bucket yang dapat dihapus.", "error"); return; }
  openModal("Hapus bucket", "<p>Bucket beserta seluruh isinya akan dihapus permanen.</p>", "Hapus", async () => {
    await deleteBucket(bucket.id);
  }, true);
};

async function deleteBucket(bucketId) {
  const folders = await getAll("folders");
  const files = await getAll("files");
  const tx = db.transaction(["buckets","folders","files"], "readwrite");
  tx.objectStore("buckets").delete(bucketId);
  folders.filter(folder => folder.bucketId === bucketId).forEach(folder => tx.objectStore("folders").delete(folder.id));
  files.filter(file => file.bucketId === bucketId).forEach(file => tx.objectStore("files").delete(file.id));
  await transactionDone(tx);
  activeBucketId = null;
  activePath = "";
  await refreshBuckets();
  showToast("Bucket berhasil dihapus.");
}

async function confirmDeleteFolder(folderId) {
  const folder = (await getAll("folders")).find(item => item.id === folderId);
  if (!folder) return;
  openModal("Hapus folder", "<p>Folder beserta seluruh isinya akan dihapus permanen.</p>", "Hapus", async () => {
    const folders = await getAll("folders");
    const files = await getAll("files");
    const folderPath = folder.parentPath ? `${folder.parentPath}/${folder.name}` : folder.name;
    const targetFolders = folders.filter(item => item.bucketId === folder.bucketId && (item.parentPath === folderPath || item.parentPath.startsWith(folderPath + "/") || item.id === folderId));
    const targetFiles = files.filter(item => item.bucketId === folder.bucketId && (item.parentPath === folderPath || item.parentPath.startsWith(folderPath + "/")));
    const tx = db.transaction(["folders","files"], "readwrite");
    targetFolders.forEach(item => tx.objectStore("folders").delete(item.id));
    targetFiles.forEach(item => tx.objectStore("files").delete(item.id));
    await transactionDone(tx);
    await refreshBuckets();
    showToast("Folder berhasil dihapus.");
  }, true);
}

async function confirmDeleteFile(fileId) {
  openModal("Hapus file", "<p>File ini akan dihapus permanen.</p>", "Hapus", async () => {
    await deleteRecord("files", fileId);
    await refreshBuckets();
    showToast("File berhasil dihapus.");
  }, true);
}

async function downloadFile(fileId) {
  try {
    const file = (await getAll("files")).find(item => item.id === fileId);
    if (!file) throw new Error("File tidak ditemukan.");
    const url = URL.createObjectURL(file.blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    showToast(error.message || "File gagal diunduh.", "error");
  }
}

function getExtension(name) {
  const match = name.toLowerCase().match(/\.([^.]+)$/);
  return match ? match[1] : "";
}

function isAllowedFile(file) {
  return ["pdf","docx","xlsx","jpg","jpeg"].includes(getExtension(file.name));
}

async function uniqueFileName(bucketId, parentPath, desiredName) {
  const files = (await getAll("files")).filter(file => file.bucketId === bucketId && file.parentPath === parentPath);
  const existing = new Set(files.map(file => file.name.toLowerCase()));
  if (!existing.has(desiredName.toLowerCase())) return desiredName;
  const dot = desiredName.lastIndexOf(".");
  const base = dot > 0 ? desiredName.substring(0,dot) : desiredName;
  const ext = dot > 0 ? desiredName.substring(dot) : "";
  let index = 1;
  while (existing.has(`${base} (${index})${ext}`.toLowerCase())) index++;
  return `${base} (${index})${ext}`;
}

// Membuat satu tingkat folder bila belum ada pada lokasi tertentu.
async function ensureFolder(parentPath, name) {
  const folders = await getAll("folders");
  const existing = folders.find(folder =>
    folder.bucketId === activeBucketId &&
    folder.parentPath === parentPath &&
    folder.name.toLowerCase() === name.toLowerCase()
  );
  if (existing) return;
  await putRecord("folders", {
    id: createId(), bucketId: activeBucketId, parentPath,
    name, createdAt: new Date().toISOString()
  });
}

// Unggah menerima file dari tombol maupun dropzone.
async function uploadFiles(fileList) {
  if (!activeBucket()) { showToast("Pilih bucket terlebih dahulu.", "error"); return; }
  const valid = [];
  for (const file of fileList) {
    if (!isAllowedFile(file)) showToast("Format tidak didukung. Gunakan PDF, DOCX, XLSX, atau JPG.", "error");
    else valid.push(file);
  }
  let successCount = 0;
  for (const file of valid) {
    try {
      const name = await uniqueFileName(activeBucketId, activePath, file.name);
      await putRecord("files", {
        id: createId(), bucketId: activeBucketId, parentPath: activePath,
        name, size: file.size, type: file.type, uploadedAt: new Date().toISOString(), blob: file
      });
      successCount++;
    } catch (error) {
      showToast(`File ${file.name} gagal diunggah: ${error.message}`, "error");
    }
  }
  if (successCount) showToast(`${successCount} file berhasil diunggah.`);
  el.searchInput.value = "";
  await refreshBuckets();
}

// Unggah folder mempertahankan struktur relatif folder yang dipilih.
async function uploadFolderFiles(fileList) {
  if (!activeBucket()) { showToast("Pilih bucket terlebih dahulu.", "error"); return; }
  let successCount = 0;
  for (const file of fileList) {
    if (!isAllowedFile(file)) {
      showToast("Format tidak didukung. Gunakan PDF, DOCX, XLSX, atau JPG.", "error");
      continue;
    }
    const relativePath = file.webkitRelativePath || file.name;
    const parts = relativePath.split("/").filter(Boolean);
    const directories = parts.slice(0, -1);
    let folderPath = activePath;
    for (const directory of directories) {
      await ensureFolder(folderPath, directory);
      folderPath = folderPath ? `${folderPath}/${directory}` : directory;
    }
    try {
      const name = await uniqueFileName(activeBucketId, folderPath, file.name);
      await putRecord("files", {
        id: createId(), bucketId: activeBucketId, parentPath: folderPath,
        name, size: file.size, type: file.type, uploadedAt: new Date().toISOString(), blob: file
      });
      successCount++;
    } catch (error) {
      showToast(`File ${file.name} gagal diunggah: ${error.message}`, "error");
    }
  }
  if (successCount) showToast(`${successCount} file dari folder berhasil diunggah.`);
  el.searchInput.value = "";
  await refreshBuckets();
}

document.getElementById("uploadBtn").onclick = () => document.getElementById("fileInput").click();
document.getElementById("fileInput").onchange = event => {
  uploadFiles(event.target.files);
  event.target.value = "";
};
document.getElementById("uploadFolderBtn").onclick = () => document.getElementById("folderInput").click();
document.getElementById("folderInput").onchange = event => {
  uploadFolderFiles(event.target.files);
  event.target.value = "";
};

["dragenter","dragover"].forEach(type => el.dropzone.addEventListener(type, event => {
  event.preventDefault();
  el.dropzone.classList.add("dragover");
}));
["dragleave","drop"].forEach(type => el.dropzone.addEventListener(type, event => {
  event.preventDefault();
  el.dropzone.classList.remove("dragover");
}));
el.dropzone.addEventListener("drop", event => uploadFiles(event.dataTransfer.files));

el.searchInput.addEventListener("input", () => {
  el.clearSearchBtn.classList.toggle("visible", Boolean(el.searchInput.value));
  renderWorkspace();
});
el.clearSearchBtn.onclick = () => {
  el.searchInput.value = "";
  el.clearSearchBtn.classList.remove("visible");
  el.searchStatus.hidden = true;
  renderWorkspace();
};

// Inisialisasi: kesalahan IndexedDB ditampilkan sebagai toast dan tidak menghentikan halaman.
(async function init() {
  try {
    db = await openDatabase();
    await initializeData();
    await refreshBuckets();
  } catch (error) {
    showToast(`IndexedDB gagal dimuat: ${error.message}`, "error");
  }
})();
