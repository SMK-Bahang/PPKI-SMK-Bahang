const API_URL = "https://script.google.com/macros/s/AKfycbynIaHXgyREjQqhxNisE-EiNIduc2jR6kQthY_E7lbyWHaOFpN1mKJYQizbr9mKQ4Le/exec";
let userEmail = localStorage.getItem("ppki_email") || "";
let userPassword = localStorage.getItem("ppki_pass") || "";
let currentUser = null;
let privilegeMatrix = null;
let currentTab = "Dashboard";
let db = { Murid: [], Kelas: [], Guru: [] };
let editState = null;
let selectedViewIdx = null;
let lastSyncTime = null;

// Status kad yang dibuka masking-nya
let revealedIds = new Set();

function maskIC(val) {
  const s = String(val || "").trim();
  if (!s || s === "-") return "-";
  if (s.length <= 4) return "••••";
  return s.slice(0, 6) + "-**-**" + s.slice(-2);
}

function maskPhone(val) {
  const s = String(val || "").trim();
  if (!s || s === "-" || s.toLowerCase().includes("tiada")) return s || "Tiada No. Tel";
  const digits = s.replace(/\D/g, "");
  if (digits.length < 6) return "••••" + digits.slice(-2);
  return digits.slice(0, 3) + "-••••" + digits.slice(-4);
}

function maskEmail(val) {
  const s = String(val || "").trim();
  if (!s || !s.includes("@")) return s || "-";
  const [user, domain] = s.split("@");
  return `${user.slice(0, 2)}***@${domain}`;
}

function toggleReveal(e, id) {
  e.stopPropagation();
  if (revealedIds.has(id)) revealedIds.delete(id);
  else revealedIds.add(id);
  renderList();
}

// Semakan Kebenaran Mengikut Tab & Tahap Privilege
function canDo(tabName, actionType) {
  if (!currentUser) return false;
  if (currentUser.isAdmin) return true;
  const perms = currentUser.permissions || {};
  const tabPerms = perms[tabName] || { view: true, add: false, edit: false, remove: false };
  return Boolean(tabPerms[actionType]);
}

// Pengurusan Tema (Dark Mode sebagai default semua pengguna)
const themes = [
  { id: "dark", name: "Dark Mode (Default)", desc: "Gelap mesra mata & jimat bateri", color: "#0f172a", swatch: "bg-slate-900" },
  { id: "default", name: "Biru Cerah (Light)", desc: "Tema rasmi biru cerah", color: "#1e40af", swatch: "bg-blue-700" },
  { id: "emerald", name: "Zamrud (Emerald)", desc: "Hijau zamrud segar & tenang", color: "#065f46", swatch: "bg-emerald-700" },
  { id: "violet", name: "Lavender (Violet)", desc: "Ungu moden & elegan", color: "#5b21b6", swatch: "bg-violet-700" }
];
let currentTheme = localStorage.getItem("ppki_theme") || "dark";

function applyTheme(themeId) {
  currentTheme = themeId;
  document.documentElement.setAttribute("data-theme", themeId);
  localStorage.setItem("ppki_theme", themeId);
  const found = themes.find(t => t.id === themeId) || themes[0];
  const meta = document.getElementById("themeColorMeta");
  if (meta) meta.setAttribute("content", found.color);
  if (currentTab === "Tetapan") renderSettings();
}

function cycleTheme() {
  const idx = themes.findIndex(t => t.id === currentTheme);
  const next = themes[(idx + 1) % themes.length];
  applyTheme(next.id);
}

applyTheme(currentTheme);

let filterMode = "all";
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
  { key: "showQuickActions", title: "Pintasan Pantas (Quick Actions)", desc: "Butang terus tambah rekod baharu" }
];

const keyFields = { Murid: "MuridID", Kelas: "KelasID", Guru: "GuruID" };
const searchPlaceholders = {
  Murid: "Cari nama murid, No. IC, kelas...",
  Kelas: "Cari nama kelas atau guru kelas...",
  Guru: "Cari nama guru, jawatan, no. telefon..."
};

function getSchemas() {
  let guruFields = ["GuruID", "Nama", "Jawatan", "Alamat Email", "No Telefon"];
  if (currentUser && currentUser.canManagePriv) guruFields.push("Privilege");
  if (currentUser && currentUser.isAdmin) guruFields.push("Akses");

  return {
    Murid: ["MuridID", "Nama", "No Kad Pengenalan", "Jantina", "TarikhLahir", "KelasID", "Nama Bapa", "Nama Ibu", "No Telefon", "Alamat"],
    Kelas: ["KelasID", "Nama Kelas", "Guru Kelas"],
    Guru: guruFields
  };
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
if (userEmail && userPassword) {
  autoLoginSavedSession();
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

function showLoginError(msg) {
  const err = document.getElementById("loginErr");
  err.innerText = msg;
  err.classList.remove("hidden");
}

function resetLoginStep() {
  document.getElementById("loginErr").classList.add("hidden");
  document.getElementById("stepEmail").classList.remove("hidden");
  document.getElementById("stepPassword").classList.add("hidden");
  document.getElementById("stepSetPassword").classList.add("hidden");
  document.getElementById("passwordInput").value = "";
  document.getElementById("newPassInput").value = "";
  document.getElementById("confirmPassInput").value = "";
}

async function autoLoginSavedSession() {
  const ok = await loadData();
  if (ok) {
    document.getElementById("loginScreen").classList.add("hidden");
    document.getElementById("userBadge").innerText = `${currentUser.name} (${currentUser.privilege})`;
    switchTab("Dashboard");
  } else {
    localStorage.removeItem("ppki_email");
    localStorage.removeItem("ppki_pass");
    document.getElementById("emailInput").value = userEmail;
  }
}

async function checkEmailStep(e) {
  e.preventDefault();
  const email = document.getElementById("emailInput").value.trim().toLowerCase();
  const btn = document.getElementById("checkEmailBtn");
  document.getElementById("loginErr").classList.add("hidden");
  if (!email) return;

  btn.innerText = "Menyemak...";
  btn.disabled = true;

  try {
    const res = await fetch(`${API_URL}?action=check&email=${encodeURIComponent(email)}`);
    const data = await res.json();
    btn.innerText = "Seterusnya";
    btn.disabled = false;

    if (data.status !== "success") {
      showLoginError(data.message || "Emel tidak sah atau belum dibenarkan oleh Admin.");
      return;
    }

    userEmail = email;
    document.getElementById("stepEmail").classList.add("hidden");
    if (data.hasPassword) {
      document.getElementById("welcomeUserText").innerText = `Selamat kembali, ${data.name}`;
      document.getElementById("stepPassword").classList.remove("hidden");
      document.getElementById("passwordInput").focus();
    } else {
      document.getElementById("newUserText").innerText = `Selamat datang, ${data.name}`;
      document.getElementById("stepSetPassword").classList.remove("hidden");
      document.getElementById("newPassInput").focus();
    }
  } catch (err) {
    btn.
