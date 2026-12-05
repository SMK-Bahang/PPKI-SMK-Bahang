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
    if (syncBtn) syncBtn.innerHTML = `<span>&#8635;
