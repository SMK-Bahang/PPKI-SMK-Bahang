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
let activePhotoFieldTarget = "Foto";

let revealedIds = new Set();

function toUpperClean(val) {
  return String(val ?? "").trim().toUpperCase();
}

// Ekstrak Tarikh Lahir (DD/MM/YYYY), Format IC (YYMMDD-PB-XXXX) & Jantina daripada No Kad Pengenalan
function parseMalaysianIC(rawIc) {
  const digits = String(rawIc || "").replace(/\D/g, "");
  if (digits.length < 6) {
    return { formattedIc: toUpperClean(rawIc), dob: "", jantina: "" };
  }

  const yy = parseInt(digits.slice(0, 2), 10);
  const mm = parseInt(digits.slice(2, 4), 10);
  const dd = parseInt(digits.slice(4, 6), 10);

  let dob = "";
  if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
    const currentYY = new Date().getFullYear() % 100;
    const fullYear = yy <= currentYY ? 2000 + yy : 1900 + yy;
    const testDate = new Date(fullYear, mm - 1, dd);
    if (
      testDate.getFullYear() === fullYear &&
      testDate.getMonth() === mm - 1 &&
      testDate.getDate() === dd
    ) {
      dob = `${String(dd).padStart(2, "0")}/${String(mm).padStart(2, "0")}/${fullYear}`;
    }
  }

  let jantina = "";
  if (digits.length === 12) {
    const lastDigit = parseInt(digits.slice(-1), 10);
    jantina = lastDigit % 2 === 1 ? "LELAKI" : "PEREMPUAN";
  }

  const formattedIc = digits.length === 12
    ? `${digits.slice(0, 6)}-${digits.slice(6, 8)}-${digits.slice(8, 12)}`
    : toUpperClean(rawIc);

  return { formattedIc, dob, jantina };
}

// Auto-isi Tarikh Lahir & Jantina dalam Borang Murid apabila No Kad Pengenalan dimasukkan
function handleIcInputAutoFill(inputEl) {
  if (!inputEl || !inputEl.form) return;
  const parsed = parseMalaysianIC(inputEl.value);

  const dobInput = inputEl.form.querySelector('[name="Tarikh Lahir"]');
  if (dobInput && parsed.dob) {
    dobInput.value = parsed.dob;
  }

  const digits = String(inputEl.value || "").replace(/\D/g, "");
  if (digits.length === 12) {
    inputEl.value = parsed.formattedIc;
    const jantinaSelect = inputEl.form.querySelector('[name="Jantina"]');
    if (jantinaSelect && !String(jantinaSelect.value || "").trim() && parsed.jantina) {
      jantinaSelect.value = parsed.jantina;
    }
  }
}

function maskIC(val) {
  const s = String(val || "").trim();
  if (!s || s === "-") return "-";
  if (s.length <= 4) return "••••";
  return s.slice(0, 6) + "-**-**" + s.slice(-2);
}

function maskOKU(val) {
  const s = String(val || "").trim();
  if (!s || s === "-") return "-";
  if (s.length <= 5) return "••••";
  return s.slice(0, 4) + "••••" + s.slice(-3);
}

function maskPhone(val) {
  const s = String(val || "").trim();
  if (!s || s === "-" || s.toLowerCase().includes("tiada")) return s || "TIADA NO. TEL";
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

function getAvatarHtml(photoUrl, sizeClass = "w-14 h-16", roundedClass = "rounded-xl", zoomMeta = null, emptyLabel = "Tiada Gambar") {
  let url = String(photoUrl || "").trim();
  if (url.includes("drive.google.com/thumbnail") && url.includes("sz=")) {
    url = url.replace(/sz=w\d+/i, "sz=w800");
  }

  if (url && (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("data:image"))) {
    const clickAttr = zoomMeta
      ? `onclick="openPhotoLightbox(event, '${escAttr(url)}', '${escAttr(zoomMeta.name || "")}', '${escAttr(zoomMeta.sub || "")}')" title="Tekan untuk besarkan gambar"`
      : "";
    const cursorClass = zoomMeta ? "cursor-zoom-in relative group" : "";
    const showZoomBadge = zoomMeta && (sizeClass.includes("w-40") || sizeClass.includes("w-full"));
    const zoomBadge = showZoomBadge
      ? `<span class="absolute bottom-1.5 right-1.5 bg-black/65 text-white text-[10px] px-2 py-0.5 rounded-md font-semibold backdrop-blur-sm">&#128269; Besarkan</span>`
      : "";

    return `<div ${clickAttr} class="${sizeClass} ${roundedClass} ${cursorClass} overflow-hidden th-card-sub border th-border shrink-0 flex items-center justify-center shadow-sm">
      <img src="${escAttr(url)}" alt="${escAttr(emptyLabel)}" loading="lazy" class="w-full h-full object-cover object-center"
        onerror="this.parentElement.innerHTML='<span class=\\'th-muted text-xl\\'>&#128196;</span>'">
      ${zoomBadge}
    </div>`;
  }

  const isLargeBox = sizeClass.includes("w-40") || sizeClass.includes("w-full");
  return `<div class="${sizeClass} ${roundedClass} th-card-sub border th-border shrink-0 flex flex-col items-center justify-center th-muted">
    <svg class="w-1/2 h-1/2 max-w-[32px] max-h-[32px] opacity-50" fill="currentColor" viewBox="0 0 24 24">
      <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/>
    </svg>
    ${isLargeBox ? `<span class="text-[10px] opacity-60 mt-1 text-center px-1">${emptyLabel}</span>` : ""}
  </div>`;
}

function openPhotoLightbox(e, url, name, sub) {
  if (e) e.stopPropagation();
  if (!url) return;
  const lb = document.getElementById("photoLightbox");
  if (!lb) return;
  document.getElementById("lightboxImg").src = url;
  document.getElementById("lightboxName").innerText = name || "Gambar Pengenalan";
  document.getElementById("lightboxSub").innerText = sub || "";
  lb.classList.remove("hidden");
  lb.classList.add("flex");
}

function closePhotoLightbox() {
  const lb = document.getElementById("photoLightbox");
  if (!lb) return;
  lb.classList.add("hidden");
  lb.classList.remove("flex");
  document.getElementById("lightboxImg").src = "";
}

function triggerPhotoPicker(photoField = "Foto") {
  activePhotoFieldTarget = photoField;
  const input = document.getElementById("hiddenPhotoInput");
  if (input) {
    input.value = "";
    input.click();
  }
}

function resizeImageToBase64(file, maxSize = 800) {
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

function getUploadButtonId(field) {
  if (field === "Foto Kad OKU") return "uploadOkuPhotoBtn";
  if (field === "Foto IC") return "uploadIcPhotoBtn";
  return "uploadPhotoBtn";
}

async function handlePhotoSelected(event) {
  const file = event.target.files && event.target.files[0];
  if (!file || !selectedViewTarget) return;

  const { type, item } = selectedViewTarget;
  const targetField = activePhotoFieldTarget || "Foto";
  const btnId = getUploadButtonId(targetField);
  const uploadBtn = document.getElementById(btnId);
  if (uploadBtn) {
    uploadBtn.disabled = true;
    uploadBtn.innerHTML = `<span class="animate-spin inline-block">&#8635;</span> <span>Memuat naik...</span>`;
  }

  try {
    const maxDim = targetField === "Foto" ? 600 : 900;
    const resized = await resizeImageToBase64(file, maxDim);

    item[targetField] = resized.dataUrl;
    renderEntityModal(type, item);
    const btnAfterPreview = document.getElementById(btnId);
    if (btnAfterPreview) {
      btnAfterPreview.disabled = true;
      btnAfterPreview.innerHTML = `<span class="animate-spin inline-block">&#8635;</span> <span>Menyimpan...</span>`;
    }

    const payload = {
      email: userEmail,
      password: userPassword,
      action: "uploadPhoto",
      sheet: type,
      photoField: targetField,
      keyField: keyFields[type],
      keyValue: item[keyFields[type]],
      base64Data: resized.base64,
      mimeType: resized.mimeType
    };

    const res = await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
    const data = await res.json();

    if (data.status === "success" && data.photoUrl) {
      item[targetField] = data.photoUrl;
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
      uploadBtn.innerText = "Muat Naik / Tukar";
    }
  }
}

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

function canDo(tabName, actionType) {
  if (!currentUser) return false;
  if (currentUser.isAdmin) return true;
  const perms = currentUser.permissions || {};
  const tabPerms = perms[tabName] || { view: true, add: false, edit: false, remove: false };
  return Boolean(tabPerms[actionType]);
}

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
const kelasGuruLinkFields = ["Guru Kelas", "GKVS PASTRI", "GKVS OPT", "GKAV", "GDKKV"];
const searchPlaceholders = {
  Murid: "Cari nama murid, No. IC, No. OKU, kelas...",
  Kelas: "Cari nama kelas, kemahiran atau guru kelas...",
  Guru: "Cari nama guru, jawatan, no. telefon..."
};

function getSchemas() {
  let guruFields = ["GuruID", "Nama", "Jawatan", "Alamat Email", "No Telefon"];
  if (currentUser && currentUser.canManagePriv) guruFields.push("Privilege");
  if (currentUser && currentUser.isAdmin) guruFields.push("Akses");

  return {
    Murid: [
      "MuridID", "Nama", "No Kad Pengenalan", "No Kad OKU", "Jantina", "Tarikh Lahir", "KelasID",
      "Rumah Sukan", "Persatuan", "Kelab", "Permainan",
      "Nama Bapa", "Nama Ibu", "No Telefon", "Alamat"
    ],
    Kelas: [
      "KelasID", "Nama Kelas", "Kemahiran", "Guru Kelas",
      "GKVS PASTRI", "GKVS OPT", "GKAV", "GDKKV"
    ],
    Guru: guruFields
  };
}

function generateUniqueId(sheetName) {
  const prefixes = { Murid: "M", Kelas: "K", Guru: "G" };
  const prefix = prefixes[sheetName] || "ID";
  const keyCol = keyFields[sheetName];
  const rows = db[sheetName] || [];

  const existingSet = new Set(
    rows.map(r => String(r[keyCol] || "").trim().toUpperCase()).filter(Boolean)
  );

  let maxNum = 0;
  rows.forEach(r => {
    const raw = String(r[keyCol] || "").trim();
    const match = raw.match(/^[A-Za-z]+(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });

  let nextNum = maxNum + 1;
  let candidate = `${prefix}${String(nextNum).padStart(3, "0")}`;
  while (existingSet.has(candidate.toUpperCase())) {
    nextNum++;
    candidate = `${prefix}${String(nextNum).padStart(3, "0")}`;
  }
  return candidate;
}

function isEmptyFieldValue(val) {
  const s = String(val ?? "").trim().toUpperCase();
  return s === "" || s === "-" || s === "N/A";
}

function normStr(val) {
  return String(val || "").trim().toLowerCase();
}

function findGuruByNameOrId(rawRef) {
  const ref = normStr(rawRef);
  if (!ref || ref === "n/a" || ref === "tiada") return null;
  return db.Guru.find(g => normStr(g["GuruID"]) === ref || normStr(g["Nama"]) === ref) || null;
}

function findKelasForMurid(murid) {
  const ref = normStr(murid["KelasID"]);
  if (!ref) return null;
  return db.Kelas.find(k => normStr(k["KelasID"]) === ref || normStr(k["Nama Kelas"]) === ref) || null;
}

function findGuruForKelas(kelas) {
  return findGuruByNameOrId(kelas["Guru Kelas"]);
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
    return kelasGuruLinkFields.some(field => {
      const val = normStr(k[field]);
      return val && (val === gId || val === gName);
    });
  });
}

function getGuruRolesInKelas(guru, kelas) {
  const gId = normStr(guru["GuruID"]);
  const gName = normStr(guru["Nama"]);
  return kelasGuruLinkFields.filter(field => {
    const val = normStr(kelas[field]);
    return val && (val === gId || val === gName);
  });
}

// Senarai pilihan dropdown standard (HURUF BESAR)
function getDropdownOptions(sheetName, fieldName, currentValue = "") {
  const valUpper = toUpperClean(currentValue);
  let options = [];

  if (sheetName === "Murid") {
    if (fieldName === "Jantina") {
      options = ["LELAKI", "PEREMPUAN"];
    } else if (fieldName === "KelasID") {
      const set = new Set(
        db.Kelas.map(k => toUpperClean(k["Nama Kelas"])).filter(Boolean)
      );
      db.Murid.forEach(m => {
        const kv = toUpperClean(m["KelasID"]);
        if (kv) set.add(kv);
      });
      options = Array.from(set);
    } else if (fieldName === "Rumah Sukan") {
      options = ["TIADA", "BLAZE", "SONIC", "FLASH", "VELOCITY"];
    } else if (fieldName === "Persatuan") {
      options = ["TIADA", "PENGAKAP ISTIMEWA"];
    } else if (fieldName === "Kelab") {
      options = ["TIADA", "PENCINTA ALAM SEKITAR"];
    } else if (fieldName === "Permainan") {
      options = ["TIADA", "BADMINTON"];
    }
  } else if (sheetName === "Kelas") {
    if (fieldName === "Kemahiran") {
      const set = new Set(
        db.Kelas.map(k => toUpperClean(k["Kemahiran"])).filter(Boolean)
      );
      options = Array.from(set);
    } else if (fieldName === "Guru Kelas") {
      const set = new Set(
        db.Guru.map(g => toUpperClean(g["Nama"])).filter(Boolean)
      );
      options = Array.from(set);
    } else if (["GKVS PASTRI", "GKVS OPT", "GKAV", "GDKKV"].includes(fieldName)) {
      const set = new Set(["N/A"]);
      db.Guru.forEach(g => {
        const nama = toUpperClean(g["Nama"]);
        if (nama) set.add(nama);
      });
      options = Array.from(set);
    }
  } else if (sheetName === "Guru") {
    if (fieldName === "Jawatan") {
      const set = new Set(
        db.Guru.map(g => toUpperClean(g["Jawatan"])).filter(Boolean)
      );
      options = Array.from(set);
    }
  }

  if (valUpper && !options.some(o => o.toUpperCase() === valUpper)) {
    options.unshift(valUpper);
  }
  return options;
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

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
  if (!err) return;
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
    const emailBox = document.getElementById("emailInput");
    if (emailBox) emailBox.value = userEmail;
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
  const loadingEl = document.getElementById("loading");
  if (loadingEl) loadingEl.classList.remove("hidden");

  try {
    const res = await fetch(`${API_URL}?action=data&email=${encodeURIComponent(userEmail)}&password=${encodeURIComponent(userPassword)}`);
    const data = await res.json();
    if (loadingEl) loadingEl.classList.add("hidden");
    if (syncBtn) syncBtn.innerHTML = `<span>&#8635;</span> <span>Sync</span>`;
    if (data.status !== "success") return false;
    currentUser = data.user;
    privilegeMatrix = data.matrix || null;
    db = {
      Murid: Array.isArray(data.murid) ? data.murid : [],
      Kelas: Array.isArray(data.kelas) ? data.kelas : [],
      Guru: Array.isArray(data.guru) ? data.guru : []
    };
    lastSyncTime = Date.now();
    const el = document.getElementById("lastSyncText");
    if (el) el.innerText = "Last sync: Just now";
    renderCurrentView();
    return true;
  } catch (e) {
    if (loadingEl) loadingEl.classList.add("hidden");
    if (syncBtn) syncBtn.innerHTML = `<span>&#8635;</span> <span>Sync</span>`;
    return false;
  }
}

function getKelasOptions() {
  const kelasSet = new Set(db.Kelas.map(k => toUpperClean(k["Nama Kelas"])).filter(Boolean));
  db.Murid.forEach(m => {
    const k = toUpperClean(m["KelasID"]);
    if (k) kelasSet.add(k);
  });
  return Array.from(kelasSet);
}

function getJawatanOptions() {
  const jawatanSet = new Set(db.Guru.map(g => toUpperClean(g["Jawatan"])).filter(Boolean));
  return Array.from(jawatanSet);
}

function getDefaultFilterVal(tab, mode) {
  if (tab === "Murid") {
    if (mode === "kelas") {
      const list = getKelasOptions();
      return list.length > 0 ? list[0] : "ALL";
    }
    if (mode === "jantina") return "LELAKI";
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
  } else {
    filterMode = "all";
    filterValue = "ALL";
  }

  document.querySelectorAll(".tab-btn").forEach(b => {
    b.className = "tab-btn th-muted text-xs py-1 px-2 flex flex-col items-center";
  });
  const activeTabBtn = document.getElementById(`tab-${tab}`);
  if (activeTabBtn) {
    activeTabBtn.className = "tab-btn th-accent-text font-bold text-xs py-1 px-2 flex flex-col items-center";
  }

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

function renderFilterBar() {
  const bar = document.getElementById("filterBar");
  if (!bar) return;
  if (currentTab === "Kelas") {
    bar.innerHTML = "";
    return;
  }

  const pillClass = (active) => active
    ? "th-accent-bg px-3 py-1 rounded-full text-xs font-semibold shadow-sm"
    : "th-card th-muted border px-3 py-1 rounded-full text-xs font-medium";

  const subPillClass = (active) => active
    ? "th-accent-soft border th-border px-2.5 py-1 rounded-lg text-xs font-bold"
    : "th-card th-muted border px-2.5 py-1 rounded-lg text-xs";

  if (currentTab === "Murid") {
    let html = `<div class="flex items-center gap-1.5 overflow-x-auto pb-1">
      <span class="text-[11px] th-muted font-semibold mr-1">Sort:</span>
      <button type="button" onclick="setFilterMode('kelas')" class="${pillClass(filterMode === 'kelas')}">Kelas</button>
      <button type="button" onclick="setFilterMode('jantina')" class="${pillClass(filterMode === 'jantina')}">Jantina</button>
      <button type="button" onclick="setFilterMode('all')" class="${pillClass(filterMode === 'all')}">Semua</button>
    </div>`;

    if (filterMode === "kelas") {
      const kelasList = [...getKelasOptions(), "ALL"];
      html += `<div class="pt-0.5">
        <select onchange="setFilterValue(this.value)" class="w-full sm:w-64 border th-input rounded-xl px-3 py-2 text-xs font-semibold">
          ${kelasList.map(k => {
            const label = k === "ALL" ? "SEMUA KELAS" : k;
            const selected = toUpperClean(filterValue) === toUpperClean(k) ? "selected" : "";
            return `<option value="${escAttr(k)}" ${selected}>${label}</option>`;
          }).join("")}
        </select>
      </div>`;
    } else if (filterMode === "jantina") {
      const jantinaList = ["LELAKI", "PEREMPUAN", "ALL"];
      html += `<div class="flex items-center gap-1.5 flex-wrap pt-0.5">
        ${jantinaList.map(j => `<button type="button" onclick="setFilterValue('${j}')" class="${subPillClass(toUpperClean(filterValue) === j)}">${j === "ALL" ? "SEMUA JANTINA" : j}</button>`).join("")}
      </div>`;
    }
    bar.innerHTML = html;
  } else if (currentTab === "Guru") {
    let html = `<div class="flex items-center gap-1.5 overflow-x-auto pb-1">
      <span class="text-[11px] th-muted font-semibold mr-1">Sort:</span>
      <button type="button" onclick="setFilterMode('jawatan')" class="${pillClass(filterMode === 'jawatan')}">Jawatan</button>
      <button type="button" onclick="setFilterMode('all')" class="${pillClass(filterMode === 'all')}">Semua</button>
    </div>`;

    if (filterMode === "jawatan") {
      const jawatanList = [...getJawatanOptions(), "ALL"];
      html += `<div class="flex items-center gap-1.5 flex-wrap pt-0.5">
        ${jawatanList.map(j => `<button type="button" onclick="setFilterValue('${escAttr(j)}')" class="${subPillClass(toUpperClean(filterValue) === toUpperClean(j))}">${j === "ALL" ? "SEMUA JAWATAN" : j}</button>`).join("")}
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
  if (!container) return;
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
    const lelaki = db.Murid.filter(m => String(m["Jantina"] || "").trim().toUpperCase().startsWith("L")).length;
    const perempuan = db.Murid.filter(m => String(m["Jantina"] || "").trim().toUpperCase().startsWith("P")).length;
    const pctL = totalMurid ? Math.round((lelaki / totalMurid) * 100) : 0;

    html += `<div class="th-card border rounded-2xl p-4 shadow-sm">
      <h3 class="font-bold text-sm th-text mb-3">Pecahan Jantina Murid</h3>
      <div class="flex justify-between text-xs font-semibold mb-1.5">
        <span class="text-blue-500">LELAKI: ${lelaki} (${pctL}%)</span>
        <span class="text-pink-500">PEREMPUAN: ${perempuan} (${totalMurid ? 100 - pctL : 0}%)</span>
      </div>
      <div class="w-full h-3 bg-pink-300/60 rounded-full overflow-hidden flex">
        <div class="bg-blue-600 h-full" style="width: ${pctL}%"></div>
      </div>
    </div>`;
  }

  if (dashSettings.showMuridPerKelas) {
    const classCounts = {};
    db.Kelas.forEach(k => {
      const nk = toUpperClean(k["Nama Kelas"]);
      if (nk) classCounts[nk] = 0;
    });
    db.Murid.forEach(m => {
      const k = toUpperClean(m["KelasID"]) || "TIADA KELAS";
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
      const role = toUpperClean(g["Jawatan"]) || "LAIN-LAIN";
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
  openEditModal(null);
}

let selectedPrivTab = "PV1";

function setSelectedPrivTab(lvl) {
  selectedPrivTab = lvl;
  renderSettings();
}

function toggleMatrixPerm(lvl, mod, perm, checked) {
  if (!privilegeMatrix || !privilegeMatrix[lvl]) return;
  if (!privilegeMatrix[lvl][mod]) privilegeMatrix[lvl][mod] = {};
  privilegeMatrix[lvl][mod][perm] = checked;
}

async function saveMatrixSettings() {
  const btn = document.getElementById("saveMatrixBtn");
  if (btn) { btn.innerText = "Menyimpan..."; btn.disabled = true; }
  try {
    await fetch(API_URL, {
      method: "POST",
      body: JSON.stringify({
        email: userEmail,
        password: userPassword,
        action: "saveMatrix",
        matrix: privilegeMatrix
      })
    });
    if (btn) { btn.innerText = "Tersimpan!"; setTimeout(() => { btn.innerText = "Simpan Kebenaran"; btn.disabled = false; }, 1500); }
  } catch (err) {
    alert("Ralat sambungan semasa menyimpan kebenaran.");
    if (btn) { btn.innerText = "Simpan Kebenaran"; btn.disabled = false; }
  }
}

function renderSettings() {
  const container = document.getElementById("view-Tetapan");
  if (!container) return;

  const fontCardsHtml = fontSizes.map(f => {
    const active = currentFontSize === f.id;
    return `<button onclick="applyFontSize('${f.id}')" class="p-3 rounded-xl border text-center transition ${active ? 'th-accent-soft border-current ring-1 ring-current' : 'th-card-sub th-border'}">
      <p class="${f.sampleClass} font-extrabold">Aa</p>
      <p class="text-xs font-bold mt-1">${f.label}</p>
      <p class="text-[10px] opacity-75 mt-0.5">${f.desc}</p>
    </button>`;
  }).join("");

  const themeCardsHtml = themes.map(t => {
    const active = currentTheme === t.id;
    return `<button onclick="applyTheme('${t.id}')" class="flex items-center gap-3 p-3 rounded-xl border text-left transition ${active ? 'th-accent-soft border-current ring-1 ring-current' : 'th-card-sub th-border'}">
      <span class="w-6 h-6 rounded-full ${t.swatch} shrink-0 border border-white/40 shadow-sm"></span>
      <div class="min-w-0">
        <p class="text-xs font-bold truncate">${t.name}</p>
        <p class="text-[10px] opacity-75 truncate">${t.desc}</p>
      </div>
    </button>`;
  }).join("");

  let adminMatrixHtml = "";
  if (currentUser && currentUser.isAdmin && privilegeMatrix) {
    const levels = ["View", "PV1", "PV2", "PV3"];
    const modules = ["Murid", "Kelas", "Guru"];
    const perms = [
      { key: "view", label: "View" },
      { key: "add", label: "Add" },
      { key: "edit", label: "Edit" },
      { key: "remove", label: "Remove" }
    ];

    const lvlTabs = levels.map(l => `
      <button onclick="setSelectedPrivTab('${l}')" class="px-3 py-1.5 rounded-lg text-xs font-bold ${selectedPrivTab === l ? 'th-accent-bg' : 'th-card-sub th-muted border th-border'}">${l}</button>
    `).join("");

    const rowsHtml = modules.map(mod => {
      const mObj = (privilegeMatrix[selectedPrivTab] && privilegeMatrix[selectedPrivTab][mod]) || {};
      const toggles = perms.map(p => `
        <label class="flex flex-col items-center gap-1 cursor-pointer">
          <span class="text-[10px] th-muted">${p.label}</span>
          <input type="checkbox" ${mObj[p.key] ? "checked" : ""} onchange="toggleMatrixPerm('${selectedPrivTab}', '${mod}', '${p.key}', this.checked)" class="w-4 h-4 accent-blue-600 rounded">
        </label>
      `).join("");

      return `<div class="flex items-center justify-between py-2.5 border-b th-border last:border-b-0">
        <span class="text-sm font-semibold th-text">${mod}</span>
        <div class="flex items-center gap-4">${toggles}</div>
      </div>`;
    }).join("");

    adminMatrixHtml = `
      <div class="th-card border rounded-2xl p-4 shadow-sm">
        <div class="flex justify-between items-start gap-2 mb-3">
          <div>
            <h2 class="font-bold text-base th-text">Kawalan Privilege Staf (Admin)</h2>
            <p class="text-xs th-muted">Tetapkan tahap kuasa pengguna dalam tab Guru atau laras kebenaran di bawah</p>
          </div>
        </div>
        <div class="flex gap-1.5 mb-3">${lvlTabs}</div>
        <div class="th-card-sub border th-border rounded-xl p-3">${rowsHtml}</div>
        <button id="saveMatrixBtn" onclick="saveMatrixSettings()" class="mt-3 w-full th-accent-bg py-2.5 rounded-xl text-xs font-semibold">Simpan Kebenaran</button>
      </div>
    `;
  }

  const togglesHtml = settingLabels.map(item => {
    const isOn = dashSettings[item.key];
    return `<div class="flex items-center justify-between py-3 border-b th-border last:border-b-0 gap-3">
      <div>
        <p class="text-sm font-semibold th-text">${item.title}</p>
        <p class="text-xs th-muted">${item.desc}</p>
      </div>
      <label class="relative inline-flex items-center cursor-pointer shrink-0">
        <input type="checkbox" class="sr-only peer" ${isOn ? "checked" : ""} onchange="toggleSetting('${item.key}', this.checked)">
        <div class="w-11 h-6 bg-slate-400/50 rounded-full peer peer-checked:bg-blue-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full"></div>
      </label>
    </div>`;
  }).join("");

  container.innerHTML = `
    <div class="th-card border rounded-2xl p-4 shadow-sm">
      <h2 class="font-bold text-base th-text">Saiz Tulisan (Font Size)</h2>
      <p class="text-xs th-muted mb-3">Laraskan saiz teks mengikut keselesaan penglihatan</p>
      <div class="grid grid-cols-3 gap-2">${fontCardsHtml}</div>
    </div>

    ${adminMatrixHtml}

    <div class="th-card border rounded-2xl p-4 shadow-sm">
      <h2 class="font-bold text-base th-text">Tema Aplikasi</h2>
      <p class="text-xs th-muted mb-3">Pilih warna tema mengikut keselesaan mata</p>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${themeCardsHtml}</div>
    </div>

    <div class="th-card border rounded-2xl p-4 shadow-sm">
      <div class="flex justify-between items-center mb-2">
        <div>
          <h2 class="font-bold text-base th-text">Tetapan Paparan Dashboard</h2>
          <p class="text-xs th-muted">Pilih maklumat yang ingin dipaparkan pada halaman utama</p>
        </div>
        <button onclick="resetSettings()" class="text-xs th-accent-text font-semibold">Set Semula</button>
      </div>
      <div class="mt-3">${togglesHtml}</div>
    </div>

    <div class="th-card border rounded-2xl p-4 shadow-sm flex justify-between items-center">
      <div>
        <p class="text-sm font-semibold th-text">Log Keluar Akaun (${currentUser ? currentUser.privilege : ""})</p>
        <p class="text-xs th-muted">${userEmail}</p>
      </div>
      <button onclick="logout()" class="bg-red-500/10 text-red-500 border border-red-500/30 px-3 py-2 rounded-xl text-xs font-semibold">Log Keluar</button>
    </div>
  `;
}

function toggleSetting(key, value) {
  dashSettings[key] = value;
  localStorage.setItem("ppki_dash_settings", JSON.stringify(dashSettings));
}

function resetSettings() {
  dashSettings = Object.assign({}, defaultSettings);
  localStorage.setItem("ppki_dash_settings", JSON.stringify(dashSettings));
  renderSettings();
}

function logout() {
  localStorage.removeItem("ppki_email");
  localStorage.removeItem("ppki_pass");
  location.reload();
}

function escAttr(str) {
  return String(str || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/"/g, "&quot;");
}

function renderList() {
  renderFilterBar();
  const searchEl = document.getElementById("searchBox");
  const q = searchEl ? searchEl.value.toLowerCase() : "";
  const container = document.getElementById("listContainer");
  if (!container) return;

  let items = (db[currentTab] || []).filter(item => Object.values(item).some(v => String(v).toLowerCase().includes(q)));

  if (currentTab === "Murid") {
    if (filterMode === "kelas") {
      if (filterValue !== "ALL") items = items.filter(m => String(m["KelasID"] || "").toLowerCase() === filterValue.toLowerCase());
      items.sort((a, b) => String(a["KelasID"] || "").localeCompare(String(b["KelasID"] || "")) || String(a["Nama"] || "").localeCompare(String(b["Nama"] || "")));
    } else if (filterMode === "jantina") {
      if (filterValue !== "ALL") items = items.filter(m => String(m["Jantina"] || "").toLowerCase() === filterValue.toLowerCase());
      items.sort((a, b) => String(a["Jantina"] || "").localeCompare(String(b["Jantina"] || "")) || String(a["Nama"] || "").localeCompare(String(b["Nama"] || "")));
    }
  } else if (currentTab === "Guru" && filterMode === "jawatan") {
    if (filterValue !== "ALL") items = items.filter(g => String(g["Jawatan"] || "").trim().toLowerCase() === filterValue.toLowerCase());
    items.sort((a, b) => String(a["Jawatan"] || "").localeCompare(String(b["Jawatan"] || "")) || String(a["Nama"] || "").localeCompare(String(b["Nama"] || "")));
  }

  currentDisplayedItems = items;

  container.innerHTML = items.map((item, idx) => {
    if (currentTab === "Murid") {
      const recId = item["MuridID"] || `M-${idx}`;
      const isRevealed = revealedIds.has(recId);
      const rawPhone = item["No Telefon"] || "";
      const rawOku = String(item["No Kad OKU"] || "").trim();
      const displayIC = isRevealed ? (item["No Kad Pengenalan"] || "-") : maskIC(item["No Kad Pengenalan"]);
      const displayOKU = rawOku ? (isRevealed ? rawOku : maskOKU(rawOku)) : "";
      const displayTel = isRevealed ? (rawPhone || "-") : maskPhone(rawPhone);
      const avatarHtml = getAvatarHtml(item["Foto"], "w-14 h-16", "rounded-xl", {
        name: item["Nama"] || "-",
        sub: `${item["MuridID"] || ""} • ${item["KelasID"] || "-"}`
      });
      const callBtnHtml = hasValidPhone(rawPhone)
        ? `<button type="button" onclick="openCallOptions(event, '${escAttr(item["Nama"] || "Waris Murid")}', '${escAttr(rawPhone)}')" class="bg-emerald-600/15 text-emerald-500 border border-emerald-500/30 px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition">
            <span>&#128222; Call</span>
          </button>`
        : "";

      return `<div onclick="openViewModal(${idx})" class="th-card p-3.5 rounded-xl shadow-sm border active:opacity-85 cursor-pointer flex items-center gap-3">
        ${avatarHtml}
        <div class="flex-1 min-w-0">
          <div class="flex justify-between items-start gap-2">
            <div class="min-w-0">
              <span class="text-xs font-mono th-muted">${item["MuridID"] || ""}</span>
              <h3 class="font-bold th-text truncate">${item["Nama"] || "-"}</h3>
            </div>
            <span class="th-accent-soft text-xs font-semibold px-2 py-0.5 rounded shrink-0">${item["KelasID"] || "-"}</span>
          </div>
          <div class="flex justify-between items-end mt-1.5 gap-2">
            <div class="min-w-0">
              <p class="text-xs th-muted">IC: ${displayIC} &bull; ${item["Jantina"] || "-"}</p>
              ${displayOKU ? `<p class="text-xs th-muted mt-0.5">OKU: ${displayOKU}</p>` : ""}
              <p class="text-xs th-muted mt-0.5">Tel: ${displayTel}</p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              ${callBtnHtml}
              <button type="button" onclick="toggleReveal(event, '${recId}')" class="th-card-sub border th-border th-accent-text px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1">
                <span>${isRevealed ? "&#128584; Sembunyi" : "&#128065;&#65039; Lihat"}</span>
              </button>
            </div>
          </div>
        </div>
      </div>`;
    }

    if (currentTab === "Kelas") {
      const kemahiranBadge = item["Kemahiran"]
        ? `<span class="th-accent-soft text-[11px] font-semibold px-2 py-0.5 rounded">${item["Kemahiran"]}</span>`
        : "";
      return `<div onclick="openViewModal(${idx})" class="th-card p-4 rounded-xl shadow-sm border active:opacity-85 cursor-pointer flex justify-between items-center gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-mono th-muted">${item["KelasID"] || ""}</span>
            ${kemahiranBadge}
          </div>
          <h3 class="font-bold th-text mt-0.5">${item["Nama Kelas"] || "-"}</h3>
          <p class="text-xs th-muted truncate">Guru Kelas: ${item["Guru Kelas"] || "-"}</p>
        </div>
        <span class="text-xs th-muted shrink-0">&rsaquo;</span>
      </div>`;
    }

    const recId = item["GuruID"] || `G-${idx}`;
    const isRevealed = revealedIds.has(recId);
    const rawPhone = item["No Telefon"] || "";
    const displayTel = isRevealed ? (rawPhone || "Tiada No. Tel") : maskPhone(rawPhone);
    const displayEmail = item["Alamat Email"] ? (isRevealed ? item["Alamat Email"] : maskEmail(item["Alamat Email"])) : "";
    const avatarHtml = getAvatarHtml(item["Foto"], "w-14 h-16", "rounded-xl", {
      name: item["Nama"] || "-",
      sub: `${item["GuruID"] || ""} • ${item["Jawatan"] || "-"}`
    });

    const callBtnHtml = hasValidPhone(rawPhone)
      ? `<button type="button" onclick="openCallOptions(event, '${escAttr(item["Nama"] || "Guru")}', '${escAttr(rawPhone)}')" class="bg-emerald-600/15 text-emerald-500 border border-emerald-500/30 px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition">
          <span>&#128222; Call</span>
        </button>`
      : "";

    const privBadge = (currentUser && currentUser.canManagePriv && item["Privilege"])
      ? `<span class="ml-1.5 text-[10px] px-1.5 py-0.5 rounded th-accent-soft font-semibold">${item["Privilege"]}</span>`
      : "";
    const accessBadge = (currentUser && currentUser.isAdmin && item["Akses"])
      ? `<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded ${item["Akses"] === "Allowed" ? "bg-emerald-500/15 text-emerald-500" : "bg-red-500/15 text-red-500"}">${item["Akses"]}</span>`
      : "";

    return `<div onclick="openViewModal(${idx})" class="th-card p-3.5 rounded-xl shadow-sm border active:opacity-85 cursor-pointer flex items-center gap-3">
      ${avatarHtml}
      <div class="flex-1 min-w-0 flex justify-between items-center gap-2">
        <div class="min-w-0">
          <span class="text-xs font-mono th-muted">${item["GuruID"] || ""}</span>${privBadge}${accessBadge}
          <h3 class="font-bold th-text truncate">${item["Nama"] || "-"}</h3>
          <p class="text-xs th-muted">${item["Jawatan"] || "-"} &bull; ${displayTel}</p>
          ${displayEmail ? `<p class="text-[11px] th-muted truncate mt-0.5">${displayEmail}</p>` : ""}
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          ${callBtnHtml}
          <button type="button" onclick="toggleReveal(event, '${recId}')" class="th-card-sub border th-border th-accent-text px-2.5 py-1 rounded-lg text-[11px] font-semibold">
            ${isRevealed ? "&#128584;" : "&#128065;&#65039;"}
          </button>
        </div>
      </div>
    </div>`;
  }).join("") || `<p class="text-center text-sm th-muted py-6">Tiada rekod dijumpai.</p>`;
}

function openViewModal(idx) {
  const item = currentDisplayedItems[idx];
  if (!item) return;
  viewHistory = [];
  renderEntityModal(currentTab, item);
}

function navigateToEntity(type, keyVal) {
  const keyCol = keyFields[type];
  const target = db[type].find(r => normStr(r[keyCol]) === normStr(keyVal));
  if (!target) return;
  if (selectedViewTarget) {
    viewHistory.push(selectedViewTarget);
  }
  renderEntityModal(type, target);
}

function goBackViewModal() {
  if (viewHistory.length === 0) return;
  const prev = viewHistory.pop();
  renderEntityModal(prev.type, prev.item);
}

function renderEntityModal(type, item) {
  selectedViewTarget = { type, item };

  const titles = {
    Murid: item["Nama"] || "Maklumat Murid",
    Kelas: item["Nama Kelas"] || "Maklumat Kelas",
    Guru: item["Nama"] || "Maklumat Staf"
  };

  const titleEl = document.getElementById("viewModalTitle");
  if (viewHistory.length > 0) {
    titleEl.innerHTML = `<button type="button" onclick="goBackViewModal()" class="th-accent-text text-sm font-bold mr-2 inline-flex items-center">&larr; Kembali</button><span>${titles[type]}</span>`;
  } else {
    titleEl.innerText = titles[type];
  }

  const editIconSvg = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 20h9"></path>
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
  </svg>`;

  const deleteIconSvg = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 6h18"></path>
    <path d="M8 6V4h8v2"></path>
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
  </svg>`;

  const closeIconSvg = `<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <line x1="18" y1="6" x2="6" y2="18"></line>
    <line x1="6" y1="6" x2="18" y2="18"></line>
  </svg>`;

  let actionIcons = "";
  if ((type === "Murid" || type === "Guru") && hasValidPhone(item["No Telefon"])) {
    actionIcons += `<button type="button" onclick="openCallOptions(event, '${escAttr(item["Nama"] || "")}', '${escAttr(item["No Telefon"])}')" title="Hubungi" class="bg-emerald-600/15 text-emerald-500 border border-emerald-500/30 px-2.5 h-9 rounded-xl text-xs font-bold inline-flex items-center gap-1 active:scale-95 transition shrink-0">&#128222; Call</button>`;
  }
  if (canDo(type, "edit")) {
    actionIcons += `<button type="button" onclick="switchViewToEdit()" title="Edit Rekod" aria-label="Edit Rekod" class="w-9 h-9 rounded-xl th-accent-soft border border-current/20 hover:opacity-85 inline-flex items-center justify-center active:scale-95 transition shrink-0">${editIconSvg}</button>`;
  }
  if (canDo(type, "remove")) {
    actionIcons += `<button type="button" onclick="deleteCurrentRecord()" title="Padam Rekod" aria-label="Padam Rekod" class="w-9 h-9 rounded-xl bg-red-500/10 text-red-400 border border-red-500/25 hover:bg-red-500/20 inline-flex items-center justify-center active:scale-95 transition shrink-0">${deleteIconSvg}</button>`;
  }
  actionIcons += `<button type="button" onclick="closeViewModal()" title="Tutup" aria-label="Tutup" class="w-9 h-9 rounded-xl th-card-sub border th-border th-muted hover:text-red-400 hover:bg-red-500/15 hover:border-red-500/30 inline-flex items-center justify-center active:scale-95 transition shrink-0">${closeIconSvg}</button>`;

  document.getElementById("viewModalActions").innerHTML = actionIcons;

  let bodyHtml = "";

  if (type === "Murid" || type === "Guru") {
    const hasPhoto = Boolean(String(item["Foto"] || "").trim());
    const subLabel = type === "Murid"
      ? `${item["MuridID"] || ""} • Kelas: ${item["KelasID"] || "-"}`
      : `${item["GuruID"] || ""} • ${item["Jawatan"] || "-"}`;

    const photoLarge = getAvatarHtml(item["Foto"], "w-40 h-44", "rounded-2xl", {
      name: item["Nama"] || "-",
      sub: subLabel
    });

    const uploadBtnHtml = canDo(type, "edit")
      ? `<button type="button" id="uploadPhotoBtn" onclick="triggerPhotoPicker('Foto')" class="th-accent-soft border border-current/25 px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition">
          <span>&#128247;</span> <span>${hasPhoto ? "Tukar Gambar" : "Muat Naik Gambar"}</span>
        </button>`
      : "";

    bodyHtml += `<div class="flex flex-col items-center justify-center py-2 pb-3 border-b th-border gap-2">
      ${photoLarge}
      <div class="text-center">
        <p class="font-bold text-base th-text leading-tight">${item["Nama"] || "-"}</p>
        <p class="text-xs th-muted mt-0.5">${subLabel}</p>
      </div>
      ${uploadBtnHtml}
      <input type="file" id="hiddenPhotoInput" accept="image/*" class="hidden" onchange="handlePhotoSelected(event)">
    </div>`;
  }

  const fields = getSchemas()[type];
  bodyHtml += fields.map(f => {
    const isKeyCol = f === keyFields[type];
    const rawVal = item[f];

    if (!isKeyCol && isEmptyFieldValue(rawVal)) {
      return "";
    }

    const val = isEmptyFieldValue(rawVal) ? "-" : String(rawVal).trim();
    const displayLabel = (type === "Murid" && f === "KelasID") ? "Kelas" : f;

    if (f === "No Telefon" && hasValidPhone(val)) {
      return `<div onclick="openCallOptions(event, '${escAttr(item["Nama"] || "")}', '${escAttr(val)}')" class="th-card-sub border th-border rounded-xl px-3.5 py-2.5 flex justify-between items-center cursor-pointer active:opacity-80">
        <div>
          <p class="text-[11px] th-muted font-medium">${displayLabel}</p>
          <p class="text-sm font-semibold th-text mt-0.5 break-words">${val}</p>
        </div>
        <span class="bg-emerald-600/15 text-emerald-500 border border-emerald-500/30 px-2.5 py-1 rounded-lg text-xs font-bold shrink-0">&#128222; Call</span>
      </div>`;
    }

    if (type === "Murid" && f === "KelasID") {
      const kelasObj = findKelasForMurid(item);
      if (kelasObj) {
        const kId = escAttr(kelasObj["KelasID"] || "");
        const kName = kelasObj["Nama Kelas"] || val;
        return `<div onclick="navigateToEntity('Kelas', '${kId}')" class="th-accent-soft border border-current/25 rounded-xl px-3.5 py-2.5 cursor-pointer active:opacity-80 flex justify-between items-center">
          <div>
            <p class="text-[11px] opacity-80 font-medium">Kelas</p>
            <p class="text-sm font-bold mt-0.5">${kName}</p>
          </div>
          <span class="text-xs font-bold">Lihat Kelas &rarr;</span>
        </div>`;
      }
    }

    if (type === "Kelas" && kelasGuruLinkFields.includes(f)) {
      const guruObj = findGuruByNameOrId(val);
      if (guruObj) {
        const gId = escAttr(guruObj["GuruID"] || "");
        const gName = guruObj["Nama"] || val;
        return `<div onclick="navigateToEntity('Guru', '${gId}')" class="th-accent-soft border border-current/25 rounded-xl px-3.5 py-2.5 cursor-pointer active:opacity-80 flex justify-between items-center gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            ${getAvatarHtml(guruObj["Foto"], "w-10 h-11", "rounded-lg")}
            <div class="min-w-0">
              <p class="text-[11px] opacity-80 font-medium">${displayLabel}</p>
              <p class="text-sm font-bold mt-0.5 truncate">${gName}</p>
            </div>
          </div>
          <span class="text-xs font-bold shrink-0">Lihat Guru &rarr;</span>
        </div>`;
      }
    }

    return `<div class="th-card-sub border th-border rounded-xl px-3.5 py-2.5">
      <p class="text-[11px] th-muted font-medium">${displayLabel}</p>
      <p class="text-sm font-semibold th-text mt-0.5 break-words">${val}</p>
    </div>`;
  }).join("");

  if (type === "Murid") {
    const kelasObj = findKelasForMurid(item);
    const guruObj = kelasObj ? findGuruForKelas(kelasObj) : null;
    if (guruObj) {
      const gId = escAttr(guruObj["GuruID"] || "");
      bodyHtml += `<div onclick="navigateToEntity('Guru', '${gId}')" class="th-accent-soft border border-current/25 rounded-xl px-3.5 py-2.5 cursor-pointer active:opacity-80 flex justify-between items-center">
        <div class="flex items-center gap-2.5 min-w-0">
          ${getAvatarHtml(guruObj["Foto"], "w-10 h-11", "rounded-lg")}
          <div class="min-w-0">
            <p class="text-[11px] opacity-80 font-medium">Guru Kelas</p>
            <p class="text-sm font-bold mt-0.5 truncate">${guruObj["Nama"] || "-"}</p>
          </div>
        </div>
        <span class="text-xs font-bold shrink-0">Lihat Guru &rarr;</span>
      </div>`;
    }

    const hasOkuPhoto = Boolean(String(item["Foto Kad OKU"] || "").trim());
    const hasIcPhoto = Boolean(String(item["Foto IC"] || "").trim());
    const canEditMurid = canDo("Murid", "edit");

    if (hasOkuPhoto || hasIcPhoto || canEditMurid) {
      const okuCardHtml = getAvatarHtml(
        item["Foto Kad OKU"],
        "w-full h-28",
        "rounded-xl",
        hasOkuPhoto ? { name: `Kad OKU • ${item["Nama"] || "-"}`, sub: item["No Kad OKU"] || item["MuridID"] || "" } : null,
        "Tiada Foto Kad OKU"
      );
      const icCardHtml = getAvatarHtml(
        item["Foto IC"],
        "w-full h-28",
        "rounded-xl",
        hasIcPhoto ? { name: `Kad Pengenalan (IC) • ${item["Nama"] || "-"}`, sub: item["No Kad Pengenalan"] || item["MuridID"] || "" } : null,
        "Tiada Foto IC"
      );

      bodyHtml += `<div class="th-card-sub border th-border rounded-xl p-3 mt-1 space-y-2.5">
        <div class="flex justify-between items-center">
          <p class="text-xs font-bold th-text">Dokumen Pengenalan</p>
          <span class="text-[10px] th-muted">Tekan gambar untuk besarkan</span>
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div class="space-y-1.5">
            <p class="text-[11px] th-muted font-semibold">Foto Kad OKU</p>
            ${okuCardHtml}
            ${canEditMurid ? `<button type="button" id="uploadOkuPhotoBtn" onclick="triggerPhotoPicker('Foto Kad OKU')" class="w-full th-accent-soft border border-current/25 py-1.5 px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition">
              <span>&#128247;</span> <span>${hasOkuPhoto ? "Tukar Kad OKU" : "Muat Naik Kad OKU"}</span>
            </button>` : ""}
          </div>
          <div class="space-y-1.5">
            <p class="text-[11px] th-muted font-semibold">Foto IC</p>
            ${icCardHtml}
            ${canEditMurid ? `<button type="button" id="uploadIcPhotoBtn" onclick="triggerPhotoPicker('Foto IC')" class="w-full th-accent-soft border border-current/25 py-1.5 px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition">
              <span>&#128247;</span> <span>${hasIcPhoto ? "Tukar Foto IC" : "Muat Naik Foto IC"}</span>
            </button>` : ""}
          </div>
        </div>
      </div>`;
    }
  } else if (type === "Kelas") {
    const muridList = findMuridInKelas(item);
    const muridRows = muridList.length
      ? muridList.map((m, i) => {
          const mId = escAttr(m["MuridID"] || "");
          return `<div onclick="navigateToEntity('Murid', '${mId}')" class="th-card border th-border rounded-lg px-3 py-2 flex justify-between items-center cursor-pointer active:opacity-80 gap-2.5">
            <div class="flex items-center gap-2.5 min-w-0">
              ${getAvatarHtml(m["Foto"], "w-10 h-11", "rounded-lg", { name: m["Nama"] || "-", sub: `${m["MuridID"] || ""} • ${m["KelasID"] || "-"}` })}
              <div class="min-w-0">
                <p class="text-xs font-bold th-text truncate">${i + 1}. ${m["Nama"] || "-"}</p>
                <p class="text-[10px] th-muted">${m["Jantina"] || "-"}</p>
              </div>
            </div>
            <span class="text-[11px] th-accent-text font-semibold shrink-0">Profil &rsaquo;</span>
          </div>`;
        }).join("")
      : `<p class="text-xs th-muted">Tiada murid berdaftar dalam kelas ini.</p>`;

    bodyHtml += `<div class="th-card-sub border th-border rounded-xl p-3 mt-2">
      <div class="flex justify-between items-center mb-2">
        <p class="text-xs font-bold th-text">Senarai Murid (${muridList.length})</p>
        <span class="text-[10px] th-muted">Tekan gambar untuk besarkan</span>
      </div>
      <div class="space-y-1.5 max-h-64 overflow-y-auto">${muridRows}</div>
    </div>`;
  } else if (type === "Guru") {
    const kelasList = findKelasForGuru(item);
    if (kelasList.length > 0) {
      const kelasChips = kelasList.map(k => {
        const kId = escAttr(k["KelasID"] || "");
        const count = findMuridInKelas(k).length;
        const roles = getGuruRolesInKelas(item, k).join(" • ");
        return `<div onclick="navigateToEntity('Kelas', '${kId}')" class="th-accent-soft border border-current/25 rounded-lg px-3 py-2 flex justify-between items-center cursor-pointer active:opacity-80">
          <div>
            <p class="text-xs font-bold">${k["Nama Kelas"] || "-"}</p>
            <p class="text-[10px] opacity-80">${roles} &bull; ${count} murid berdaftar</p>
          </div>
          <span class="text-[11px] font-bold">Lihat Kelas &rarr;</span>
        </div>`;
      }).join("");

      const allMuridGuru = kelasList.flatMap(k => findMuridInKelas(k));
      const muridChips = allMuridGuru.map((m, i) => {
        const mId = escAttr(m["MuridID"] || "");
        return `<div onclick="navigateToEntity('Murid', '${mId}')" class="th-card border th-border rounded-lg px-3 py-2 flex justify-between items-center cursor-pointer active:opacity-80 gap-2.5">
          <div class="flex items-center gap-2.5 min-w-0">
            ${getAvatarHtml(m["Foto"], "w-10 h-11", "rounded-lg", { name: m["Nama"] || "-", sub: `${m["MuridID"] || ""} • ${m["KelasID"] || "-"}` })}
            <div class="min-w-0">
              <p class="text-xs font-bold th-text truncate">${i + 1}. ${m["Nama"] || "-"}</p>
              <p class="text-[10px] th-muted">${m["KelasID"] || "-"} &bull; ${m["Jantina"] || "-"}</p>
            </div>
          </div>
          <span class="text-[11px] th-accent-text font-semibold shrink-0">Profil &rsaquo;</span>
        </div>`;
      }).join("");

      bodyHtml += `<div class="th-card-sub border th-border rounded-xl p-3 mt-2 space-y-2.5">
        <div>
          <p class="text-xs font-bold th-text mb-1.5">Kelas &amp; Peranan Berkaitan (${kelasList.length})</p>
          <div class="space-y-1.5">${kelasChips}</div>
        </div>
        ${allMuridGuru.length ? `<div>
          <p class="text-xs font-bold th-text mb-1.5">Murid Seliaan (${allMuridGuru.length})</p>
          <div class="space-y-1.5 max-h-56 overflow-y-auto">${muridChips}</div>
        </div>` : ""}
      </div>`;
    }
  }

  document.getElementById("viewModalBody").innerHTML = bodyHtml;
  document.getElementById("viewModal").classList.remove("hidden");
  document.getElementById("viewModal").classList.add("flex");
}

function closeViewModal() {
  viewHistory = [];
  selectedViewTarget = null;
  document.getElementById("viewModal").classList.add("hidden");
  document.getElementById("viewModal").classList.remove("flex");
}

function switchViewToEdit() {
  if (!selectedViewTarget) return;
  const { type, item } = selectedViewTarget;
  closeViewModal();
  openEditModalRecord(type, item);
}

async function deleteCurrentRecord() {
  if (!selectedViewTarget) return;
  const { type, item } = selectedViewTarget;
  const label = item["Nama"] || item["Nama Kelas"] || item[keyFields[type]];
  if (!confirm(`Padam rekod "${label}" secara kekal?`)) return;

  const payload = {
    email: userEmail,
    password: userPassword,
    sheet: type,
    action: "remove",
    keyField: keyFields[type],
    keyValue: item[keyFields[type]]
  };

  closeViewModal();
  document.getElementById("loading").classList.remove("hidden");
  try {
    const res = await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
    const data = await res.json();
    if (data.status !== "success") alert(data.message || "Gagal memadam rekod.");
    loadData();
  } catch (err) {
    document.getElementById("loading").classList.add("hidden");
    alert("Ralat sambungan semasa memadam rekod.");
  }
}

function openEditModal(idx = null) {
  const item = idx !== null ? currentDisplayedItems[idx] : null;
  openEditModalRecord(currentTab, item);
}

function getFieldPlaceholder(sheetName, fieldName) {
  if (fieldName === "No Kad OKU") return "CONTOH: LD010223000123";
  if (fieldName === "No Telefon") return "CONTOH: 012-3456789";
  if (fieldName === "Alamat Email") return "CONTOH: NAMA@MOE-DL.EDU.MY";
  if (fieldName === "No Kad Pengenalan") return "CONTOH: 090617-12-1673";
  if (fieldName === "Tarikh Lahir") return "DD/MM/YYYY";
  return "";
}

function openEditModalRecord(targetTab, item = null) {
  if (item && !canDo(targetTab, "edit")) return;
  if (!item && !canDo(targetTab, "add")) return;
  editState = { sheet: targetTab, item };

  const modalTitles = {
    Murid: item ? "Edit Maklumat Murid" : "Tambah Murid Baru",
    Kelas: item ? "Edit Maklumat Kelas" : "Tambah Kelas Baru",
    Guru: item ? "Edit Maklumat Cikgu" : "Tambah Cikgu Baru"
  };
  document.getElementById("modalTitle").innerText = modalTitles[targetTab];

  const autoId = !item ? generateUniqueId(targetTab) : "";
  const fields = getSchemas()[targetTab];

  const dropdownFieldsBySheet = {
    Murid: ["Jantina", "KelasID", "Rumah Sukan", "Persatuan", "Kelab", "Permainan"],
    Kelas: ["Kemahiran", "Guru Kelas", "GKVS PASTRI", "GKVS OPT", "GKAV", "GDKKV"],
    Guru: ["Jawatan"]
  };

  const activeDropdowns = dropdownFieldsBySheet[targetTab] || [];

  document.getElementById("recordForm").innerHTML = fields.map(f => {
    const isKeyField = f === keyFields[targetTab];
    const isReadOnly = Boolean(item && isKeyField);
    const displayLabel = (targetTab === "Murid" && f === "KelasID") ? "Kelas" : f;

    let defaultVal = "";
    if (!item) {
      if (isKeyField) defaultVal = autoId;
      else if (targetTab === "Murid" && ["Rumah Sukan", "Persatuan", "Kelab", "Permainan"].includes(f)) defaultVal = "TIADA";
      else if (targetTab === "Kelas" && ["GKVS PASTRI", "GKVS OPT", "GKAV", "GDKKV"].includes(f)) defaultVal = "N/A";
    }

    const rawVal = item ? item[f] : defaultVal;
    const valUpper = toUpperClean(rawVal);
    const valAttr = String(rawVal || "").replace(/"/g, "&quot;");

    if (f === "Privilege") {
      const levels = (currentUser && currentUser.isAdmin)
        ? ["View", "PV1", "PV2", "PV3", "Admin"]
        : ["View", "PV1", "PV2", "PV3"];
      return `<div>
        <label class="block text-xs font-semibold th-muted mb-1">Tahap Kuasa (Privilege)</label>
        <select name="Privilege" class="w-full border th-input rounded-lg px-3 py-2 text-sm">
          ${levels.map(l => `<option value="${l}" ${rawVal === l ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </div>`;
    }

    if (f === "Akses") {
      return `<div>
        <label class="block text-xs font-semibold th-muted mb-1">Akses Login</label>
        <select name="Akses" class="w-full border th-input rounded-lg px-3 py-2 text-sm">
          <option value="Allowed" ${rawVal === "Allowed" ? "selected" : ""}>Allowed</option>
          <option value="Blocked" ${rawVal !== "Allowed" ? "selected" : ""}>Blocked</option>
        </select>
      </div>`;
    }

    if (activeDropdowns.includes(f)) {
      const opts = getDropdownOptions(targetTab, f, valUpper);
      const emptyOptionHtml = (!item && opts.length === 0)
        ? `<option value="">-- TIADA PILIHAN SEDIA ADA --</option>`
        : `<option value="">-- PILIH ${escAttr(displayLabel.toUpperCase())} --</option>`;

      return `<div>
        <label class="block text-xs font-semibold th-muted mb-1">${displayLabel}</label>
        <select name="${f}" class="w-full border th-input rounded-lg px-3 py-2 text-sm font-medium">
          ${emptyOptionHtml}
          ${opts.map(opt => `<option value="${escAttr(opt)}" ${valUpper === opt.toUpperCase() ? "selected" : ""}>${opt}</option>`).join("")}
        </select>
      </div>`;
    }

    const placeholder = getFieldPlaceholder(targetTab, f);
    const phAttr = placeholder ? `placeholder="${escAttr(placeholder)}"` : "";
    const icAttr = (targetTab === "Murid" && f === "No Kad Pengenalan") ? `oninput="handleIcInputAutoFill(this)"` : "";
    const upperClass = isReadOnly ? "" : " uppercase";

    return `<div>
      <label class="block text-xs font-semibold th-muted mb-1">${displayLabel}${!item && isKeyField ? ' <span class="text-[10px] opacity-75">(Auto)</span>' : ""}</label>
      <input name="${f}" value="${valAttr}" ${phAttr} ${icAttr} ${isReadOnly ? "readonly class='w-full border th-input-readonly rounded-lg px-3 py-2 text-sm'" : `class='w-full border th-input${upperClass} rounded-lg px-3 py-2 text-sm'`}>
    </div>`;
  }).join("");

  document.getElementById("editModal").classList.remove("hidden");
  document.getElementById("editModal").classList.add("flex");
}

function closeEditModal() {
  document.getElementById("editModal").classList.add("hidden");
  document.getElementById("editModal").classList.remove("flex");
}

async function saveRecord(e) {
  e.preventDefault();
  const btn = document.getElementById("saveBtn");
  btn.innerText = "Menyimpan...";
  btn.disabled = true;

  try {
    const targetSheet = editState ? editState.sheet : currentTab;
    const existingItem = editState ? editState.item : null;

    const formData = new FormData(e.target);
    let record = {};
    formData.forEach((v, k) => {
      if (k === "Privilege" || k === "Akses") {
        record[k] = String(v || "").trim();
      } else {
        record[k] = toUpperClean(v);
      }
    });

    if (targetSheet === "Murid" && record["No Kad Pengenalan"] !== undefined) {
      const parsed = parseMalaysianIC(record["No Kad Pengenalan"]);
      const oldIcDigits = existingItem ? String(existingItem["No Kad Pengenalan"] || "").replace(/\D/g, "") : "";
      const newIcDigits = String(record["No Kad Pengenalan"] || "").replace(/\D/g, "");
      const icChanged = newIcDigits && newIcDigits !== oldIcDigits;

      record["No Kad Pengenalan"] = parsed.formattedIc;
      if (parsed.dob && (icChanged || !String(record["Tarikh Lahir"] || "").trim())) {
        record["Tarikh Lahir"] = parsed.dob;
      }
    }

    if (!existingItem && !String(record[keyFields[targetSheet]] || "").trim()) {
      record[keyFields[targetSheet]] = generateUniqueId(targetSheet);
    }

    if (existingItem) {
      ["Foto", "Foto Kad OKU", "Foto IC"].forEach(pf => {
        if (existingItem[pf]) record[pf] = existingItem[pf];
      });
    }

    const payload = {
      email: userEmail,
      password: userPassword,
      sheet: targetSheet,
      action: existingItem ? "edit" : "add",
      keyField: keyFields[targetSheet],
      keyValue: existingItem ? existingItem[keyFields[targetSheet]] : "",
      record
    };

    const res = await fetch(API_URL, { method: "POST", body: JSON.stringify(payload) });
    const data = await res.json();
    btn.innerText = "Simpan";
    btn.disabled = false;
    if (data.status !== "success") {
      alert(data.message || "Gagal menyimpan rekod.");
      return;
    }
    closeEditModal();
    loadData();
  } catch (err) {
    btn.innerText = "Simpan";
    btn.disabled = false;
    alert("Ralat sambungan semasa menyimpan rekod.");
  }
}
