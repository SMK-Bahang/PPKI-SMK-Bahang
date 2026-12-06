function getSchemas() {
  let guruFields = ["GuruID", "Nama", "Jawatan", "Alamat Email", "No Telefon"];
  if (currentUser && currentUser.canManagePriv) guruFields.push("Privilege");
  if (currentUser && currentUser.isAdmin) guruFields.push("Akses");

  return {
    Murid: [
      "MuridID", "Nama", "No Kad Pengenalan", "Jantina", "Tarikh Lahir", "KelasID",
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
