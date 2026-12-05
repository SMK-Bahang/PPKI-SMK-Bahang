const API_URL = "https://script.google.com/macros/s/AKfycbynIaHXgyREjQqhxNisE-EiNIduc2jR6kQthY_E7lbyWHaOFpN1mKJYQizbr9mKQ4Le/exec";
let userEmail = localStorage.getItem("ppki_email") || "";
let currentUser = null;
let currentTab = "Dashboard";
let db = { Murid: [], Kelas: [], Guru: [] };
let editState = null;
let lastSyncTime = null;

// Tetapan mode susunan/tapisan senarai
let filterMode = "all"; // Murid: "all" | "kelas" | "jantina" ; Guru: "all" | "jawatan"
let filterValue = "ALL";
let currentDisplayedItems = [];

const defaultSettings = {
  showTotalMurid: true,
  showTotalKelas: true,
  showTotalGuru: true,
  showJantina: true,
  showMuridPerKelas: true,
  showGuruJawatan: true,
  showQuickActions: true
};

let dashSettings = Object.assign({}, defaultSettings, JSON.parse(localStorage.getItem("ppki_dash_settings") || "{}"));

const settingLabels = [
  { key: "showTotalMurid", title: "Jumlah Keseluruhan Murid", desc: "Paparkan kad jumlah murid berdaftar" },
  { key: "showTotalKelas", title: "Jumlah Kelas PPKI", desc: "Paparkan kad bilangan kelas aktif" },
  { key: "showTotalGuru", title: "Jumlah Guru & PPM", desc: "Paparkan kad bilangan guru dan PPM" },
  { key: "showJantina", title: "Pecahan Jantina Murid", desc: "Statistik murid Lelaki vs Perempuan" },
  { key: "showMuridPerKelas", title: "Pecahan Murid Mengikut Kelas", desc: "Senarai bilangan murid bagi setiap kelas" },
  { key: "showGuruJawatan", title: "Pecahan Kakitangan Mengikut Jawatan", desc: "Statistik mengikut peranan staf" },
  { key: "showQuickActions", title: "Pintasan Pantas (Quick Actions)", desc: "Butang terus tambah Murid, Kelas & Cikgu" }
];

const keyFields = { Murid: "MuridID", Kelas: "KelasID", Guru: "GuruID" };
const searchPlaceholders = {
  Murid: "Cari nama murid, No. IC, kelas...",
  Kelas: "Cari nama kelas atau guru kelas...",
  Guru: "Cari nama guru, jawatan, no. telefon..."
};

function getSchemas() {
  return {
    Murid: ["MuridID", "Nama", "No Kad Pengenalan", "Jantina", "TarikhLahir", "KelasID", "Nama Bapa", "Nama Ibu", "No Telefon", "Alamat"],
    Kelas: ["KelasID", "Nama Kelas", "Guru Kelas"],
    Guru: currentUser && currentUser.isAdmin
      ? ["GuruID", "Nama", "Jawatan", "Alamat Email", "No Telefon", "Akses"]
      : ["GuruID", "Nama", "Jawatan", "Alamat Email", "No Telefon"]
  };
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
if (userEmail) {
  document.getElementById("emailInput").value = userEmail;
  login();
}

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
  const email = document.getElementById("emailInput").value.trim().toLowerCase();
  const btn = document.getElementById("loginBtn");
  const err = document.getElementById("loginErr");
  if (!email) return;

  btn.innerText = "Menyemak...";
  btn.disabled = true;
  err.classList.add("hidden");
  userEmail = email;

  const ok = await loadData();
  btn.innerText = "Masuk";
  btn.disabled = false;

  if (ok) {
    localStorage.setItem("ppki_email", email);
    document.getElementById("loginScreen").classList.add("hidden");
    document.getElementById("userBadge").innerText = `${currentUser.name} (${currentUser.role})`;
    switchTab("Dashboard");
  } else {
    localStorage.removeItem("ppki_email");
    err.classList.remove("hidden");
  }
}

async function loadData() {
  const syncBtn = document.getElementById("syncBtn");
  if (syncBtn) syncBtn.innerHTML = `<span class="animate-spin inline-block">&#8635;</span> <span>Syncing...</span>`;
  document.getElementById("loading").classList.remove("hidden");

  try {
    const res = await fetch(`${API_URL}?email=${encodeURIComponent(userEmail)}`); const data = await res.json(); document.getElementById("loading").classList.add("hidden"); if (syncBtn) syncBtn.innerHTML = `<span>&#8635;</span> <span>Sync</span>`; if (data.status !== "success") return false; currentUser = data.user; db = { Murid: data.murid, Kelas: data.kelas, Guru: data.guru }; lastSyncTime = Date.now(); const el = document.getElementById("lastSyncText"); if (el) el.innerText = "Last sync: Just now"; renderCurrentView(); return true; } catch (e) { document.getElementById("loading").classList.add("hidden"); if (syncBtn) syncBtn.innerHTML = `<span>&#8635;</span> <span>Sync</span>`; return false; } }  function switchTab(tab) { currentTab = tab; filterMode = "all"; filterValue = "ALL";  document.querySelectorAll(".tab-btn").forEach(b => { b.className = "tab-btn text-slate-500 text-xs py-1 px-2 flex flex-col items-center"; }); document.getElementById(`tab-${tab}`).className = "tab-btn text-blue-700 font-bold text-xs py-1 px-2 flex flex-col items-center";

  document.getElementById("view-Dashboard").classList.add("hidden");
  document.getElementById("view-List").classList.add("hidden");
  document.getElementById("view-Tetapan").classList.add("hidden");

  if (tab === "Dashboard") {
    document.getElementById("view-Dashboard").classList.remove("hidden");
    renderDashboard();
  } else if (tab === "Tetapan") {
    document.getElementById("view-Tetapan").classList.remove("hidden");
    renderSettings();
  } else {
    document.getElementById("view-List").classList.remove("hidden");
    const addBtn = document.getElementById("addBtn");
    const addLabels = { Murid: "+ Murid Baru", Kelas: "+ Kelas Baru", Guru: "+ Cikgu Baru" };
    addBtn.innerText = addLabels[tab];
    if (currentUser && currentUser.canEdit) addBtn.classList.remove("hidden");
    else addBtn.classList.add("hidden");
    document.getElementById("searchBox").placeholder = searchPlaceholders[tab];
    renderList();
  }
}

function setFilterMode(mode) {
  filterMode = mode;
  filterValue = "ALL";
  renderList();
}

function setFilterValue(val) {
  filterValue = val;
  renderList();
}

function renderFilterBar() {
  const bar = document.getElementById("filterBar");
  if (currentTab === "Kelas") {
    bar.innerHTML = "";
    return;
  }

  const pillClass = (active) => active
    ? "bg-blue-700 text-white px-3 py-1 rounded-full text-xs font-semibold shadow-sm"
    : "bg-white text-slate-600 border px-3 py-1 rounded-full text-xs font-medium hover:bg-slate-50";

  const subPillClass = (active) => active
    ? "bg-blue-100 text-blue-800 border border-blue-300 px-2.5 py-1 rounded-lg text-xs font-bold"
    : "bg-white text-slate-600 border px-2.5 py-1 rounded-lg text-xs";

  if (currentTab === "Murid") {
    let html = `<div class="flex items-center gap-1.5 overflow-x-auto pb-1">
      <span class="text-[11px] text-slate-400 font-semibold mr-1">Susun:</span>
      <button onclick="setFilterMode('all')" class="${pillClass(filterMode === 'all')}">Semua</button>
      <button onclick="setFilterMode('kelas')" class="${pillClass(filterMode === 'kelas')}">Kelas</button>
      <button onclick="setFilterMode('jantina')" class="${pillClass(filterMode === 'jantina')}">Jantina</button>
    </div>`;

    if (filterMode === "kelas") {
      const kelasSet = new Set(db.Kelas.map(k => k["Nama Kelas"]).filter(Boolean));
      db.Murid.forEach(m => { if (m["KelasID"]) kelasSet.add(m["KelasID"]); });
      const kelasList = ["ALL", ...Array.from(kelasSet)];
      html += `<div class="flex items-center gap-1.5 flex-wrap pt-0.5">
        ${kelasList.map(k => `<button onclick="setFilterValue('${k}')" class="${subPillClass(filterValue === k)}">${k === "ALL" ? "Semua Kelas" : k}</button>`).join("")}
      </div>`;
    } else if (filterMode === "jantina") {
      const jantinaList = ["ALL", "Lelaki", "Perempuan"];
      html += `<div class="flex items-center gap-1.5 flex-wrap pt-0.5">
        ${jantinaList.map(j => `<button onclick="setFilterValue('${j}')" class="${subPillClass(filterValue === j)}">${j === "ALL" ? "Semua Jantina" : j}</button>`).join("")}
      </div>`;
    }
    bar.innerHTML = html;
  } else if (currentTab === "Guru") {
    let html = `<div class="flex items-center gap-1.5 overflow-x-auto pb-1">
      <span class="text-[11px] text-slate-400 font-semibold mr-1">Susun:</span>
      <button onclick="setFilterMode('all')" class="${pillClass(filterMode === 'all')}">Semua</button>
      <button onclick="setFilterMode('jawatan')" class="${pillClass(filterMode === 'jawatan')}">Jawatan</button>
    </div>`;

    if (filterMode === "jawatan") {
      const jawatanSet = new Set(db.Guru.map(g => (g["Jawatan"] || "").trim()).filter(Boolean));
      const jawatanList = ["ALL", ...Array.from(jawatanSet)];
      html += `<div class="flex items-center gap-1.5 flex-wrap pt-0.5">
        ${jawatanList.map(j => `<button onclick="setFilterValue('${j}')" class="${subPillClass(filterValue === j)}">${j === "ALL" ? "Semua Jawatan" : j}</button>`).join("")}
      </div>`;
    }
    bar.innerHTML = html;
  }
}

function renderCurrentView() {
  if (currentTab === "Dashboard") renderDashboard();
  else if (currentTab === "Tetapan") renderSettings();
  else renderList();
}

function renderDashboard() {
  const container = document.getElementById("view-Dashboard");
  const totalMurid = db.Murid.length;
  const totalKelas = db.Kelas.length;
  const totalGuru = db.Guru.length;

  let html = `<div class="flex justify-between items-center">
    <h2 class="font-bold text-slate-800 text-base">Ringkasan Data PPKI</h2>
    <button onclick="switchTab('Tetapan')" class="text-xs text-blue-700 font-semibold">Ubah Paparan &#9881;</button>
  </div>`;

  let topCards = "";
  if (dashSettings.showTotalMurid) {
    topCards += `<div onclick="switchTab('Murid')" class="bg-gradient-to-br from-blue-600 to-blue-800 text-white p-4 rounded-2xl shadow-sm cursor-pointer active:scale-95 transition">
      <p class="text-xs text-blue-100">Jumlah Murid</p>
      <p class="text-3xl font-extrabold mt-1">${totalMurid}</p>
      <p class="text-[11px] text-blue-200 mt-1">Lihat senarai &rarr;</p>
    </div>`;
  }
  if (dashSettings.showTotalKelas) {
    topCards += `<div onclick="switchTab('Kelas')" class="bg-white border p-4 rounded-2xl shadow-sm cursor-pointer active:scale-95 transition">
      <p class="text-xs text-slate-500">Jumlah Kelas</p>
      <p class="text-3xl font-extrabold text-slate-800 mt-1">${
