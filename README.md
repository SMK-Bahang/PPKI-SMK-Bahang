# Sistem Maklumat PPKI SMK Bahang 📱🏫

Aplikasi Web Progresif (**PWA**) ringan dan mesra telefon pintar untuk memudahkan guru dan Pembantu Pengurusan Murid (PPM) **PPKI SMK Bahang** memantau statistik, mencari, menambah, dan mengemas kini rekod **Murid**, **Kelas**, dan **Guru** secara masa nyata (*real-time*).

🔗 **Pautan Aplikasi (Live Web App):**  
👉 [https://smk-bahang.github.io/PPKI-SMK-Bahang/](https://smk-bahang.github.io/PPKI-SMK-Bahang/)

---

## ✨ Ciri-Ciri Utama

- **Dashboard Interaktif:** Paparan ringkasan jumlah murid, kelas, kakitangan, pecahan jantina, serta bilangan murid mengikut kelas yang boleh dihidupkan atau dimatikan mengikut keperluan.
- **Pengurusan 3 Modul Utama:** Pengurusan bersepadu bagi rekod **Murid**, **Kelas**, dan **Guru / PPM**.
- **Carian & Susunan Pantas:** Cari maklumat serta-merta dan susun senarai murid mengikut **Kelas** atau **Jantina**, serta senarai kakitangan mengikut **Jawatan**.
- **Log Masuk Berasaskan Emel & Kata Laluan:** Pengesahan emel berdaftar dengan penetapan kata laluan peribadi pada log masuk kali pertama serta kawalan kebenaran akses (`Allowed` / `Blocked`) oleh Admin.
- **Kawalan Peranan (*Role-Based Access*):** Rekod pentadbir (*Admin*) disembunyikan daripada paparan pengguna biasa, manakala kebenaran menambah dan menyunting data dikhaskan kepada guru berdaftar.
- **4 Pilihan Tema Paparan:** Menyokong tema **Default (Biru)**, **Dark Mode**, **Zamrud (Emerald)**, dan **Lavender (Violet)**.
- **Penyegerakan Google Sheets:** Semua data disimpan secara berpusat dan automatik di dalam pangkalan data Google Sheets dengan pemasa status penyegerakan (*Last sync*).

---

## 📲 Cara Pasang di Telefon Pintar (Add to Home Screen)

Aplikasi ini boleh dipasang terus seperti aplikasi mudah alih biasa tanpa perlu memuat turun melalui Play Store atau App Store:

### Pengguna Android (Google Chrome)
1. Buka pautan **[https://smk-bahang.github.io/PPKI-SMK-Bahang/](https://smk-bahang.github.io/PPKI-SMK-Bahang/)** di pelayar **Chrome**.
2. Tekan ikon **menu tiga titik (`⋮`)** di penjuru kanan atas.
3. Pilih **Add to Home screen** atau **Install app**, kemudian tekan **Install / Add**.

### Pengguna iPhone / iPad (Safari)
1. Buka pautan **[https://smk-bahang.github.io/PPKI-SMK-Bahang/](https://smk-bahang.github.io/PPKI-SMK-Bahang/)** di pelayar **Safari**.
2. Tekan ikon **Share** (petak dengan anak panah ke atas di bahagian bawah).
3. Skrol ke bawah dan pilih **Add to Home Screen**, kemudian tekan **Add**.

---

## 🔐 Panduan Log Masuk Kali Pertama

1. Masukkan **Alamat Email** rasmi yang telah didaftarkan dalam sistem dan tekan **Seterusnya**.
2. Bagi pengguna kali pertama, cipta **kata laluan baharu** (minimum 6 aksara) dan tekan **Simpan & Log Masuk**.
3. Jika terlupa kata laluan, hubungi **Admin PPKI** untuk menetapkan semula kata laluan akaun anda.

---

## 🛠️ Struktur & Teknologi

- **Frontend:** HTML5, Tailwind CSS, Vanilla JavaScript & Progressive Web App (`manifest.json` + `sw.js`)
- **Hosting:** GitHub Pages (`smk-bahang.github.io`)
- **Backend & Pangkalan Data:** Google Sheets + Google Apps Script Web App API

---

*Dibangunkan untuk kegunaan pengurusan dalaman **PPKI SMK Bahang**.*
