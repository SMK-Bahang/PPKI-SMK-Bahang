const API_URL = "https://script.google.com/macros/s/AKfycbynIaHXgyREjQqhxNisE-EiNIduc2jR6kQthY_E7lbyWHaOFpN1mKJYQizbr9mKQ4Le/exec";
let userEmail = localStorage.getItem("ppki_email") || "";
let userPassword = localStorage.getItem("ppki_pass") || "";
let currentUser = null;
let privilegeMatrix = null;
let currentTab = "Dashboard";
let db = { Murid: [], Kelas: [], Guru: [] };
let editState = null;
let selectedViewTarget = null;
let viewHistory = [];
let lastSyncTime = null;
let activeCallRawNumber = "";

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

// Paparan Gambar Pengenalan (Potret Jelas + Boleh Klik untuk Besarkan)
function getAvatarHtml(photoUrl, sizeClass = "w-14 h-16", roundedClass = "rounded-xl", zoomMeta = null) {
  let url = String(photoUrl || "").trim();
  if (url.includes("drive.google.com/thumbnail") && url.includes("sz=")) {
    url = url.replace(/sz=w\d+/i, "sz=w800");
  }

  if (url && (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("data:image"))) {
    const clickAttr = zoomMeta
      ? `onclick="openPhotoLightbox(event, '${escAttr(url)}', '${escAttr(zoomMeta.name || "")}', '${escAttr(zoomMeta.sub || "")}')" title="Tekan untuk besarkan gambar"`
      : "";
    const cursorClass = zoomMeta ? "cursor-zoom-in relative group" : "";
    const zoomBadge = zoomMeta && sizeClass.includes("w-40")
      ? `<span class="absolute bottom-1.5 right-1.5 bg-black/65 text-white text-[10px] px-2 py-0.5 rounded-md font-semibold backdrop-blur-sm">&#128269; Besarkan</span>`
      : "";

    return `<div ${clickAttr} class="${sizeClass} ${roundedClass} ${cursorClass} overflow-hidden th-card-sub border th-border shrink-0 flex items-center justify-center shadow-sm">
      <img src="${escAttr(url)}" alt="Gambar" loading="lazy" class="w-full h-full object-cover object-top"
        onerror="this.parentElement.innerHTML='<span class=\\'th-muted text-xl\\'>&#128100;</span>'">
      ${zoomBadge}
    </div>`;
  }

  return `<div class="${sizeClass} ${roundedClass} th-card-sub border th-border shrink-0 flex flex-col items-center justify-center th-muted">
    <svg class="w-1/2 h-1/2 opacity-50" fill="currentColor" viewBox="0 0 24 24">
      <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/>
    </svg>
    ${sizeClass.includes("w-40") ? `<span class="text-[10px] opacity-60 mt-1">Tiada Gambar</span>` : ""}
  </div>`;
}

function openPhotoLightbox(e, url, name, sub) {
  if (e) e.stopPropagation();
  if (!url) return;
  document.getElementById("lightboxImg").src = url;
  document.getElementById("lightboxName").innerText = name || "Gambar Pengenalan";
  document.getElementById("lightboxSub").innerText = sub || "";
  document.getElementById("photoLightbox").classList.remove("hidden");
  document.getElementById("photoLightbox").classList.add("flex");
}

function closePhotoLightbox() {
  document.getElementById("photoLightbox").classList.add("hidden");
  document.getElementById("photoLightbox").classList.remove("flex");
  document.getElementById("lightboxImg").src = "";
}

// Mampat Gambar (Resolusi Tajam 600px) & Muat Naik ke Google Drive
function triggerPhotoPicker() {
  const input = document.getElementById("hiddenPhotoInput");
  if (input) {
    input.value = "";
    input.click();
  }
}

function resizeImageToBase64(file, maxSize = 600) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let w = img.width;
        let h = img.height;
        if (w > h) {
          if (w > maxSize) { h = Math.round((h * maxSize) / w); w = maxSize; }
        } else {
          if (h > maxSize) { w = Math.round((w * maxSize) / h); h = maxSize; }
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
        resolve({
          dataUrl,
          base64: dataUrl.split(",")[1],
          mimeType: "image/jpeg"
        });
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function handlePhotoSelected(event) {
  const file = event.target.files && event.target.files[0];
  if (!file || !selectedViewTarget) return;

  const { type, item } = selectedViewTarget;
  const uploadBtn = document.getElementById("uploadPhotoBtn");
  if (uploadBtn) {
    uploadBtn.disabled = true;
    uploadBtn.innerHTML = `<span class="animate-spin inline-block">&#8635;</span> <span>Memuat naik...</span>`;
  }

  try {
    const resized = await resizeImageToBase64(file, 600);

    item["Foto"] = resized.dataUrl;
    renderEntityModal(type, item);
    const btnAfterPreview = document.getElementById("uploadPhotoBtn");
    if (btnAfterPreview) {
      btnAfterPreview.disabled = true;
      btnAfterPreview.innerHTML = `<span class="animate-spin inline-block">&#8635;</span> <span>Menyimpan ke Drive...</span>`;
    }

    const payload = {
      email: userEmail,
      password: userPassword,
      action: "uploadPhoto",
      sheet: type,
      keyField: keyFields[type],
      keyValue: item[keyFields[type]],
      base64Data: resized.base64,
      mimeType: resized.mimeType
    };

    const res = await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
    const data = await res.json();

    if (data.status === "success" && data.photoUrl) {
      item["Foto"] = data.photoUrl;
      renderEntityModal(type, item);
      renderCurrentView();
    } else {
      alert(data.message || "Gagal menyimpan gambar ke Google Drive.");
      loadData();
    }
  } catch (err) {
    alert("Ralat semasa memproses atau memuat naik gambar.");
    if (uploadBtn) {
      uploadBtn.disabled = false;
      uploadBtn.innerText = "Muat Naik / Tukar Gambar";
    }
  }
}

// Semakan & Format Nombor Telefon untuk Panggilan Biasa & WhatsApp
function hasValidPhone(raw) {
  const s = String(raw || "").trim();
  if (!s || s === "-" || s.toLowerCase().includes("tiada")) return false;
  return s.replace(/\D/g, "").length >= 7;
}

function normalizePhoneNumbers(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return { tel: "", wa: "" };
  let wa = digits;
  if (wa.startsWith("0")) wa = "6" + wa;
  else if (!wa.startsWith("60") && wa.length <= 10) wa = "60" + wa;
  const tel = digits.startsWith("0") ? digits : "+" + digits;
  return { tel, wa };
}

function openCallOptions(e, name, rawPhone) {
  if (e) e.stopPropagation();
  const displayPhone = String(rawPhone || "").trim();
  if (!hasValidPhone(displayPhone)) {
    alert("Tiada nombor telefon sah direkodkan.");
    return;
  }

  const { tel, wa } = normalizePhoneNumbers(displayPhone);
  activeCallRawNumber = displayPhone;

  document.getElementById("callModalName").innerText = name || "Hubungi";
  document.getElementById("callModalNumber").innerText = displayPhone;
  document.getElementById("callPhoneLink").href = `tel:${tel}`;
  document.getElementById("callWaLink").href = `https://wa.me/${wa}`;

  const copyBtn = document.getElementById("copyPhoneBtn");
  if (copyBtn) copyBtn.innerHTML = `<span>&#128203;</span> <span>Salin Nombor Telefon</span>`;

  document.getElementById("callModal").classList.remove("hidden");
  document.getElementById("callModal").classList.add("flex");
}

function closeCallModal() {
  document.getElementById("callModal").classList.add("hidden");
  document.getElementById("callModal").classList.remove("flex");
}

function copyCallNumber() {
  if (!activeCallRawNumber) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(activeCallRawNumber);
  }
  const copyBtn = document.getElementById("copyPhoneBtn");
  if (copyBtn) copyBtn.innerHTML = `<span>&#9989;</span> <span>Nombor Disalin!</span>`;
  setTimeout(closeCallModal, 700);
}

// Semakan Kebenaran Mengikut Tab & Tahap Privilege
function canDo(tabName, actionType) {
  if (!currentUser) return false;
  if (currentUser.isAdmin) return true;
  const perms = currentUser.permissions || {};
  const tabPerms = perms[tabName] || { view: true, add: false, edit: false, remove: false };
  return Boolean(tabPerms[actionType]);
}

// Pengurusan Saiz Tulisan (3 Tahap: Kecil / Sederhana / Besar)
const fontSizes = [
  { id: "normal", label: "Kecil", desc: "Saiz standard (100%)", sampleClass: "text-xs" },
  { id: "medium", label: "Sederhana", desc: "Lebih jelas (+15%)", sampleClass: "text-sm" },
  { id: "large",  label: "Besar", desc: "Sangat jelas (+30%)", sampleClass: "text-base" }
];
let currentFontSize = localStorage.getItem("ppki_font_size") || "normal";

function applyFontSize(sizeId) {
  currentFontSize = sizeId;
  document.documentElement.setAttribute("data-font", sizeId);
  localStorage.setItem("ppki_font_size", sizeId);
  if (currentTab === "Tetapan") renderSettings();
}

applyFontSize(currentFontSize);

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

let filterMode = "kelas";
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

// Helper Carian Hubungan Murid <-> Kelas <-> Guru
function normStr(val) {
  return String(val || "").trim().toLowerCase();
}

function findKelasForMurid(murid) {
  const ref = normStr(murid["KelasID"]);
  if (!ref) return null;
  return db.Kelas.find(k => normStr(k["KelasID"]) === ref || normStr(k["Nama Kelas"]) === ref) || null;
}

function findGuruForKelas(kelas) {
  const ref = normStr(kelas["Guru Kelas"]);
  if (!ref) return null;
  return db.Guru.find(g => normStr(g["GuruID"]) === ref || normStr(g["Nama"]) === ref) || null;
}

function findMuridInKelas(kelas) {
  const kId = normStr(kelas["KelasID"]);
  const kName = normStr(kelas["Nama Kelas"]);
  return db.Murid.filter(m => {
    const mKelas = normStr(m["KelasID"]);
    return mKelas && (mKelas === kId || mKelas === kName);
  });
}

function findKelasForGuru(guru) {
  const gId = normStr(guru["GuruID"]);
  const gName = normStr(guru["Nama"]);
  return db.Kelas.filter(k => {
    const kGuru = normStr(k["Guru Kelas"]);
    return kGuru && (kGuru === gId || kGuru === gName);
  });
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
    btn.innerText = "Seterusnya";
    btn.disabled = false;
    showLoginError("Ralat sambungan ke pelayan.");
  }
}

async function verifyPasswordStep(e) {
  e.preventDefault();
  const pass = document.getElementById("passwordInput").value.trim();
  const btn = document.getElementById("verifyPassBtn");
  document.getElementById("loginErr").classList.add("hidden");
  if (!pass) return;

  btn.innerText = "Mengesahkan...";
  btn.disabled = true;
  userPassword = pass;

  const ok = await loadData();
  btn.innerText = "Log Masuk";
  btn.disabled = false;

  if (ok) {
    localStorage.setItem("ppki_email", userEmail);
    localStorage.setItem("ppki_pass", userPassword);
    document.getElementById("loginScreen").classList.add("hidden");
    document.getElementById("userBadge").innerText = `${currentUser.name} (${currentUser.privilege})`;
    switchTab("Dashboard");
  } else {
    showLoginError("Kata laluan tidak tepat. Sila cuba lagi.");
  }
}

async function createPasswordStep(e) {
  e.preventDefault();
  const newPass = document.getElementById("newPassInput").value.trim();
  const confirmPass = document.getElementById("confirmPassInput").value.trim();
  const btn = document.getElementById("setPassBtn");
  document.getElementById("loginErr").classList.add("hidden");

  if (newPass.length < 6) {
    showLoginError("Kata laluan mestilah sekurang-kurangnya 6 aksara.");
    return;
  }
  if (newPass !== confirmPass) {
    showLoginError("Pengesahan kata laluan tidak sepadan.");
    return;
  }

  btn.innerText = "Menyimpan...";
  btn.disabled = true;

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      body: JSON.stringify({ action: "setPassword", email: userEmail, newPassword: newPass })
    });
    const data = await res.json();
    if (data.status !== "success") {
      btn.innerText = "Simpan & Log Masuk";
      btn.disabled = false;
      showLoginError(data.message || "Gagal menetapkan kata laluan.");
      return;
    }

    userPassword = newPass;
    const ok = await loadData();
    btn.innerText = "Simpan & Log Masuk";
    btn.disabled = false;

    if (ok) {
      localStorage.setItem("ppki_email", userEmail);
      localStorage.setItem("ppki_pass", userPassword);
      document.getElementById("loginScreen").classList.add("hidden");
      document.getElementById("userBadge").innerText = `${currentUser.name} (${currentUser.privilege})`;
      switchTab("Dashboard");
    }
  } catch (err) {
    btn.innerText = "Simpan & Log Masuk";
    btn.disabled = false;
    showLoginError("Ralat sambungan ke pelayan.");
  }
}

async function loadData() {
  const syncBtn = document.getElementById("syncBtn");
  if (syncBtn) syncBtn.innerHTML = `<span class="animate-spin inline-block">&#8635;</span> <span>Syncing...</span>`;
  document.getElementById("loading").classList.remove("hidden");

  try {
    const res = await fetch(`${API_URL}?action=data&email=${encodeURIComponent(userEmail)}&password=${encodeURIComponent(userPassword)}`);
    const data = await res.json();
    document.getElementById("loading").classList.add("hidden");
    if (syncBtn) syncBtn.innerHTML = `<span>&#8635;</span> <span>Sync</span>`;
    if (data.status !== "success") return false;
    currentUser = data.user;
    privilegeMatrix = data.matrix || null;
    db = { Murid: data.murid, Kelas: data.kelas, Guru: data.guru };
    lastSyncTime = Date.now();
    const el = document.getElementById("lastSyncText");
    if (el) el.innerText = "Last sync: Just now";
    renderCurrentView();
    return true;
  } catch (e) {
    document.getElementById("loading").classList.add("hidden");
    if (syncBtn) syncBtn.innerHTML = `<span>&#8635;</span> <span>Sync</span>`;
    return false;
  }
}

function getKelasOptions() {
  const kelasSet = new Set(db.Kelas.map(k => (k["Nama Kelas"] || "").trim()).filter(Boolean));
  db.Murid.forEach(m => {
    const k = (m["KelasID"] || "").trim();
    if (k) kelasSet.add(k);
  });
  return Array.from(kelasSet);
}

function getJawatanOptions() {
  const jawatanSet = new Set(db.Guru.map(g => (g["Jawatan"] || "").trim()).filter(Boolean));
  return Array.from(jawatanSet);
}

function getDefaultFilterVal(tab, mode) {
  if (tab === "Murid") {
    if (mode === "kelas") {
      const list = getKelasOptions();
      return list.length > 0 ? list[0] : "ALL";
    }
    if (mode === "jantina") return "Lelaki";
  } else if (tab === "Guru" && mode === "jawatan") {
    const list = getJawatanOptions();
    return list.length > 0 ? list[0] : "ALL";
  }
  return "ALL";
}

function switchTab(tab) {
  currentTab = tab;
  revealedIds.clear();

  if (tab === "Murid") {
    filterMode = "kelas";
    filterValue = getDefaultFilterVal("Murid", "kelas");
  } else if (tab === "Guru") {
    filterMode = "jawatan";
    filterValue = getDefaultFilterVal("Guru", "jawatan");
  } else {
    filterMode = "all";
    filterValue = "ALL";
  }

  document.querySelectorAll(".tab-btn").forEach(b => {
    b.className = "tab-btn th-muted text-xs py-1 px-2 flex flex-col items-center";
  });
  document.getElementById(`tab-${tab}`).className = "tab-btn th-accent-text font-bold text-xs py-1 px-2 flex flex-col items-center";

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
    if (canDo(tab, "add")) addBtn.classList.remove("hidden");
    else addBtn.classList.add("hidden");
    document.getElementById("searchBox").placeholder = searchPlaceholders[tab];
    renderList();
  }
}

function setFilterMode(mode) {
  filterMode = mode;
  filterValue = getDefaultFilterVal(currentTab, mode);
  renderList();
}

function setFilterValue(val) {
  filterValue = val;
  renderList();
}

function renderFilterBar(totalCount = null) {
  const bar = document.getElementById("filterBar");
  if (currentTab === "Kelas") {
    bar.innerHTML = "";
    return;
  }

  const pillClass = (active) => active
    ? "th-accent-bg px-3 py-1 rounded-full text-xs font-semibold shadow-sm"
    : "th-card th-muted border px-3 py-1 rounded-full text-xs font-medium";

  const countBadgeHtml = totalCount !== null
    ? `<span class="text-xs th-muted font-semibold shrink-0 px-1">${totalCount} rekod</span>`
    : "";

  if (currentTab === "Murid") {
    let html = `<div class="flex items-center gap-1.5 overflow-x-auto pb-1">
      <span class="text-[11px] th-muted font-semibold mr-1">Sort:</span>
      <button onclick="setFilterMode('kelas')" class="${pillClass(filterMode === 'kelas')}">Kelas</button>
      <button onclick="setFilterMode('jantina')" class="${pillClass(filterMode === 'jantina')}">Jantina</button>
      <button onclick="setFilterMode('all')" class="${pillClass(filterMode === 'all')}">Semua</button>
    </div>`;

    if (filterMode === "kelas") {
      const kelasList = [...getKelasOptions(), "ALL"];
      const optionsHtml = kelasList.map(k => {
        const label = k === "ALL" ? "Semua Kelas" : k;
        const selected = filterValue === k ? "selected" : "";
        return `<option value="${escAttr(k)}" ${selected}>${label}</option>`;
      }).join("");

      html += `<div class="flex items-center justify-between gap-2 pt-0.5">
        <div class="relative flex-1">
          <select onchange="setFilterValue(this.value)" class="w-full appearance-none border th-input rounded-xl pl-3.5 pr-9 py-2 text-xs font-bold shadow-sm focus:outline-none">
            ${optionsHtml}
          </select>
          <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 th-muted text-xs">&#9662;</span>
        </div>
        ${countBadgeHtml}
      </div>`;
    } else if (filterMode === "jantina") {
      const jantinaList = ["Lelaki", "Perempuan", "ALL"];
      const optionsHtml = jantinaList.map(j => {
        const label = j === "ALL" ? "Semua Jantina" : j;
        const selected = filterValue === j ? "selected" : "";
        return `<option value="${j}" ${selected}>${label}</option>`;
      }).join("");

      html += `<div class="flex items-center justify-between gap-2 pt-0.5">
        <div class="relative flex-1">
          <select onchange="setFilterValue(this.value)" class="w-full appearance-none border th-input rounded-xl pl-3.5 pr-9 py-2 text-xs font-bold shadow-sm focus:outline-none">
            ${optionsHtml}
          </select>
          <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 th-muted text-xs">&#9662;</span>
        </div>
        ${countBadgeHtml}
      </div>`;
    }
    bar.innerHTML = html;
  } else if (currentTab === "Guru") {
    let html = `<div class="flex items-center gap-1.5 overflow-x-auto pb-1">
      <span class="text-[11px] th-muted font-semibold mr-1">Sort:</span>
      <button onclick="setFilterMode('jawatan')" class="${pillClass(filterMode === 'jawatan')}">Jawatan</button>
      <button onclick="setFilterMode('all')" class="${pillClass(filterMode === 'all')}">Semua</button>
    </div>`;

    if (filterMode === "jawatan") {
      const jawatanList = [...getJawatanOptions(), "ALL"];
      const optionsHtml = jawatanList.map(j => {
        const label = j === "ALL" ? "Semua Jawatan" : j;
        const selected = filterValue === j ? "selected" : "";
        return `<option value="${escAttr(j)}" ${selected}>${label}</option>`;
      }).join("");

      html += `<div class="flex items-center justify-between gap-2 pt-0.5">
        <div class="relative flex-1">
          <select onchange="setFilterValue(this.value)" class="w-full appearance-none border th-input rounded-xl pl-3.5 pr-9 py-2 text-xs font-bold shadow-sm focus:outline-none">
            ${optionsHtml}
          </select>
          <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 th-muted text-xs">&#9662;</span>
        </div>
        ${countBadgeHtml}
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
    <h2 class="font-bold th-text text-base">Ringkasan Data PPKI</h2>
    <button onclick="switchTab('Tetapan')" class="text-xs th-accent-text font-semibold">Ubah Paparan &#9881;</button>
  </div>`;

  let topCards = "";
  if (dashSettings.showTotalMurid) {
    topCards += `<div onclick="switchTab('Murid')" class="th-hero p-4 rounded-2xl shadow-sm cursor-pointer active:scale-95 transition">
      <p class="text-xs text-white/80">Jumlah Murid</p>
      <p class="text-3xl font-extrabold mt-1">${totalMurid}</p>
      <p class="text-[11px] text-white/80 mt-1">Lihat senarai &rarr;</p>
    </div>`;
  }
  if (dashSettings.showTotalKelas) {
    topCards += `<div onclick="switchTab('Kelas')" class="th-card border p-4 rounded-2xl shadow-sm cursor-pointer active:scale-95 transition">
      <p class="text-xs th-muted">Jumlah Kelas</p>
      <p class="text-3xl font-extrabold th-text mt-1">${totalKelas}</p>
      <p class="text-[11px] th-accent-text mt-1">Lihat kelas &rarr;</p>
    </div>`;
  }
  if (dashSettings.showTotalGuru) {
    topCards += `<div onclick="switchTab('Guru')" class="th-card border p-4 rounded-2xl shadow-sm cursor-pointer active:scale-95 transition">
      <p class="text-xs th-muted">Guru &amp; PPM</p>
      <p class="text-3xl font-extrabold th-text mt-1">${totalGuru}</p>
      <p class="text-[11px] th-accent-text mt-1">Lihat staf &rarr;</p>
    </div>`;
  }
  if (topCards) {
    html += `<div class="grid grid-cols-2 sm:grid-cols-3 gap-3">${topCards}</div>`;
  }

  if (dashSettings.showJantina) {
    const lelaki = db.Murid.filter(m => String(m["Jantina"] || "").toLowerCase().startsWith("l")).length;
    const perempuan = db.Murid.filter(m => String(m["Jantina"] || "").toLowerCase().startsWith("p")).length;
    const pctL = totalMurid ? Math.round((lelaki / totalMurid) * 100) : 0;
    const pctP = totalMurid ? 100 - pctL : 0;

    html += `<div class="th-card border rounded-2xl p-4 shadow-sm">
      <h3 class="font-bold text-sm th-text mb-3">Pecahan Jantina Murid</h3>
      <div class="flex justify-between text-xs font-semibold mb-1.5">
        <span class="text-blue-500">Lelaki: ${lelaki} (${pctL}%)</span>
        <span class="text-pink-500">Perempuan: ${perempuan} (${pctP}%)</span>
      </div>
      <div class="w-full h-3 bg-pink-300/60 rounded-full overflow-hidden flex">
        <div class="bg-blue-600 h-full" style="width: ${pctL}%"></div>
      </div>
    </div>`;
  }

  if (dashSettings.showMuridPerKelas) {
    const classCounts = {};
    db.Kelas.forEach(k => { if (k["Nama Kelas"]) classCounts[k["Nama Kelas"]] = 0; });
    db.Murid.forEach(m => {
      const k = m["KelasID"] || "Tiada Kelas";
      classCounts[k] = (classCounts[k] || 0) + 1;
    });

    const rows = Object.entries(classCounts).map(([kelas, count]) => `
      <div class="flex justify-between items-center py-2 border-b th-border last:border-b-0">
        <span class="text-sm font-medium th-text">${kelas}</span>
        <span class="th-accent-soft font-bold text-xs px-2.5 py-1 rounded-full">${count} murid</span>
      </div>
    `).join("") || `<p class="text-xs th-muted">Tiada data kelas.</p>`;

    html += `<div class="th-card border rounded-2xl p-4 shadow-sm">
      <h3 class="font-bold text-sm th-text mb-2">Bilangan Murid Mengikut Kelas</h3>
      <div>${rows}</div>
    </div>`;
  }

  if (dashSettings.showGuruJawatan) {
    const roleCounts = {};
    db.Guru.forEach(g => {
      const role = (g["Jawatan"] || "Lain-lain").trim();
      roleCounts[role] = (roleCounts[role] || 0) + 1;
    });

    const badges = Object.entries(roleCounts).map(([role, count]) => `
      <div class="th-card-sub border rounded-xl p-3 text-center">
        <p class="text-lg font-extrabold th-text">${count}</p>
        <p class="text-xs th-muted font-medium">${role}</p>
      </div>
    `).join("") || `<p class="text-xs th-muted">Tiada data guru.</p>`;

    html += `<div class="th-card border rounded-2xl p-4 shadow-sm">
      <h3 class="font-bold text-sm th-text mb-3">Kakitangan Mengikut Jawatan</h3>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">${badges}</div>
    </div>`;
  }

  const canAddAny = canDo("Murid", "add") || canDo("Kelas", "add") || canDo("Guru", "add");
  if (dashSettings.showQuickActions && canAddAny) {
    html += `<div class="th-card border rounded-2xl p-4 shadow-sm">
      <h3 class="font-bold text-sm th-text mb-3">Pintasan Pantas</h3>
      <div class="grid grid-cols-3 gap-2">
        ${canDo("Murid", "add") ? `<button onclick="quickAdd('Murid')" class="bg-emerald-500/10 text-emerald-600 border border-emerald-500/30 py-2.5 px-2 rounded-xl text-xs font-semibold active:scale-95 transition">+ Murid Baru</button>` : ""}
        ${canDo("Kelas", "add") ? `<button onclick="quickAdd('Kelas')" class="bg-blue-500/10 text-blue-600 border border-blue-500/30 py-2.5 px-2 rounded-xl text-xs font-semibold active:scale-95 transition">+ Kelas Baru</button>` : ""}
        ${canDo("Guru", "add") ? `<button onclick="quickAdd('Guru')" class="bg-purple-500/10 text-purple-600 border border-purple-500/30 py-2.5 px-2 rounded-xl text-xs font-semibold active:scale-95 transition">+ Cikgu Baru</button>` : ""}
      </div>
    </div>`;
  }

  container.innerHTML = html;
}

function quickAdd(targetTab) {
  switchTab(targetTab);
  openEdit