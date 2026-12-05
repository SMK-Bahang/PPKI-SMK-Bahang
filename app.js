const API_URL = "https://script.google.com/macros/s/AKfycbynIaHXgyREjQqhxNisE-EiNIduc2jR6kQthY_E7lbyWHaOFpN1mKJYQizbr9mKQ4Le/exec";
let userPin = localStorage.getItem("ppki_pin") || "";
let currentTab = "Murid";
let db = { Murid: [], Kelas: [], Guru: [] };
let editState = null;
let lastSyncTime = null;

const schemas = {
  Murid: ["MuridID", "Nama", "No Kad Pengenalan", "Jantina", "TarikhLahir", "KelasID", "Nama Bapa", "Nama Ibu", "No Telefon", "Alamat"],
  Kelas: ["KelasID", "Nama Kelas", "Guru Kelas"],
  Guru: ["GuruID", "Nama", "Jawatan", "Alamat Email", "No Telefon"]
};
const keyFields = { Murid: "MuridID", Kelas: "KelasID", Guru: "GuruID" };
const searchPlaceholders = {
  Murid: "Cari nama murid, No. IC, kelas...",
  Kelas: "Cari nama kelas atau guru kelas...",
  Guru: "Cari nama guru, jawatan, no. telefon..."
};

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
if (userPin) {
  document.getElementById("pinInput").value = userPin;
  login();
}

// Kemas kini teks 'Last sync' setiap saat
setInterval(() => {
  if (!lastSyncTime) return;
  const diffSec = Math.floor((Date.now() - lastSyncTime) / 1000);
  const el = document.getElementById("lastSyncText");
  if (!el) return;
  if (diffSec < 5) el.innerText = "Last sync: Just now";
  else if (diffSec < 60) el.innerText = `Last sync: ${diffSec}s ago`;
  else el.innerText = `Last sync: ${Math.floor(diffSec / 60)}m ago`;
}, 1000);

async function login() {
  const pin = document.getElementById("pinInput").value.trim();
  const btn = document.getElementById("loginBtn");
  const err = document.getElementById("loginErr");
  if (!pin) return;

  btn.innerText = "Menyemak...";
  btn.disabled = true;
  err.classList.add("hidden");
  userPin = pin;

  const ok = await loadData();
  btn.innerText = "Masuk";
  btn.disabled = false;

  if (ok) {
    localStorage.setItem("ppki_pin", pin);
    document.getElementById("loginScreen").classList.add("hidden");
  } else {
    err.classList.remove("hidden");
  }
}

async function loadData() {
  const syncBtn = document.getElementById("syncBtn");
  if (syncBtn) syncBtn.innerHTML = `<span class="animate-spin inline-block">&#8635;</span> <span>Syncing...</span>`;
  document.getElementById("loading").classList.remove("hidden");

  try {
    const res = await fetch(`${API_URL}?pin=${encodeURIComponent(userPin)}`);
    const data = await res.json();
    document.getElementById("loading").classList.add("hidden");
    if (syncBtn) syncBtn.innerHTML = `<span>&#8635;</span> <span>Sync</span>`;
    if (data.status !== "success") return false;
    db = { Murid: data.murid, Kelas: data.kelas, Guru: data.guru };
    lastSyncTime = Date.now();
    const el = document.getElementById("lastSyncText");
    if (el) el.innerText = "Last sync: Just now";
    renderList();
    return true;
  } catch (e) {
    document.getElementById("loading").classList.add("hidden");
    if (syncBtn) syncBtn.innerHTML = `<span>&#8635;</span> <span>Sync</span>`;
    return false;
  }
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll(".tab-btn").forEach(b => b.className = "tab-btn text-slate-500 text-sm py-1 px-4");
  document.getElementById(`tab-${tab}`).className = "tab-btn text-blue-700 font-bold text-sm py-1 px-4";

  const addLabels = {
    Murid: "+ Murid Baru",
    Kelas: "+ Kelas Baru",
    Guru: "+ Cikgu Baru"
  };
  document.getElementById("addBtn").innerText = addLabels[tab];
  document.getElementById("searchBox").placeholder = searchPlaceholders[tab];
  renderList();
}

function renderList() {
  const q = document.getElementById("searchBox").value.toLowerCase();
  const container = document.getElementById("listContainer");
  const items = db[currentTab].filter(item => Object.values(item).some(v => String(v).toLowerCase().includes(q)));

  container.innerHTML = items.map((item, idx) => {
    if (currentTab === "Murid") {
      return `<div onclick="openModal(${idx})" class="bg-white p-4 rounded-xl shadow-sm border active:bg-blue-50 cursor-pointer">
        <div class="flex justify-between items-start">
          <div>
            <span class="text-xs font-mono text-slate-400">${item["MuridID"] || ""}</span>
            <h3 class="font-bold text-slate-900">${item["Nama"] || "-"}</h3>
          </div>
          <span class="bg-blue-100 text-blue-800 text-xs font-semibold px-2 py-0.5 rounded">${item["KelasID"] || "-"}</span>
        </div>
        <p class="text-xs text-slate-500 mt-1">IC: ${item["No Kad Pengenalan"] || "-"} &bull; ${item["Jantina"] || "-"}</p>
        <p class="text-xs text-slate-600 mt-1">Tel: ${item["No Telefon"] || "-"}</p>
      </div>`;
    }
    if (currentTab === "Kelas") {
      return `<div onclick="openModal(${idx})" class="bg-white p-4 rounded-xl shadow-sm border active:bg-blue-50 cursor-pointer flex justify-between items-center">
        <div>
          <span class="text-xs font-mono text-slate-400">${item["KelasID"] || ""}</span>
          <h3 class="font-bold text-slate-900">Kelas ${item["Nama Kelas"] || "-"}</h3>
          <p class="text-xs text-slate-500">Guru Kelas: ${item["Guru Kelas"] || "-"}</p>
        </div>
        <span class="text-xs text-blue-600 font-semibold">Edit</span>
      </div>`;
    }
    return `<div onclick="openModal(${idx})" class="bg-white p-4 rounded-xl shadow-sm border active:bg-blue-50 cursor-pointer flex justify-between items-center">
      <div>
        <span class="text-xs font-mono text-slate-400">${item["GuruID"] || ""}</span>
        <h3 class="font-bold text-slate-900">${item["Nama"] || "-"}</h3>
        <p class="text-xs text-slate-500">${item["Jawatan"] || "-"} &bull; ${item["No Telefon"] || "Tiada No. Tel"}</p>
      </div>
      <span class="text-xs text-blue-600 font-semibold">Edit</span>
    </div>`;
  }).join("") || `<p class="text-center text-sm text-slate-400 py-6">Tiada rekod dijumpai.</p>`;
}

function openModal(idx = null) {
  const q = document.getElementById("searchBox").value.toLowerCase();
  const filtered = db[currentTab].filter(item => Object.values(item).some(v => String(v).toLowerCase().includes(q)));
  const item = idx !== null ? filtered[idx] : null;
  editState = item;

  const modalTitles = {
    Murid: item ? "Edit Maklumat Murid" : "Tambah Murid Baru",
    Kelas: item ? "Edit Maklumat Kelas" : "Tambah Kelas Baru",
    Guru: item ? "Edit Maklumat Cikgu" : "Tambah Cikgu Baru"
  };
  document.getElementById("modalTitle").innerText = modalTitles[currentTab];

  const fields = schemas[currentTab];
  document.getElementById("recordForm").innerHTML = fields.map(f => {
    const isReadOnly = item && f === keyFields[currentTab];
    const val = item ? String(item[f] || "").replace(/"/g, "&quot;") : "";
    return `<div>
      <label class="block text-xs font-semibold text-slate-600 mb-1">${f}</label>
      <input name="${f}" value="${val}" ${isReadOnly ? "readonly class='w-full border bg-slate-100 text-slate-500 rounded-lg px-3 py-2 text-sm'" : "class='w-full border rounded-lg px-3 py-2 text-sm'"}>
    </div>`;
  }).join("");
  document.getElementById("editModal").classList.remove("hidden");
  document.getElementById("editModal").classList.add("flex");
}

function closeModal() {
  document.getElementById("editModal").classList.add("hidden");
  document.getElementById("editModal").classList.remove("flex");
}

async function saveRecord(e) {
  e.preventDefault();
  const btn = document.getElementById("saveBtn");
  btn.innerText = "Menyimpan...";
  btn.disabled = true;

  const formData = new FormData(e.target);
  let record = {};
  formData.forEach((v, k) => record[k] = v);

  const payload = {
    pin: userPin,
    sheet: currentTab,
    action: editState ? "edit" : "add",
    keyField: keyFields[currentTab],
    keyValue: editState ? editState[keyFields[currentTab]] : "",
    record
  };

  await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
  btn.innerText = "Simpan";
  btn.disabled = false;
  closeModal();
  loadData();
}
