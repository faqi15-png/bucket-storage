# Bucket Storage - Universitas Pamulang

Aplikasi simulasi cloud storage bergaya Amazon S3 yang dibuat dengan HTML, CSS, dan JavaScript murni. Seluruh metadata dan isi file disimpan di IndexedDB browser.

## Fitur

- Manajemen bucket dan folder, pencarian rekursif, unggah drag-and-drop atau pemilihan file/folder, unduh, hapus, dan ringkasan seluruh bucket.
- Validasi nama, penanganan nama file ganda, dan konfirmasi aksi menggunakan modal sendiri.
- Desain responsif dengan tema indigo.
- Penyimpanan persist ke IndexedDB.

## Struktur file

- `index.html` - struktur antarmuka.
- `style.css` - tema dan tata letak responsif.
- `app.js` - database, render, dan seluruh interaksi aplikasi.
- `README.md` - dokumentasi proyek.

## Menjalankan secara lokal

Tidak ada proses build atau dependensi.

1. Buka `index.html` langsung dari browser modern (Chrome/Edge/Firefox), atau
2. Jalankan Live Server pada folder proyek.

Gunakan protokol HTTP atau localhost untuk pengalaman paling konsisten. Browser harus mengizinkan IndexedDB.

## Deploy ke Vercel

1. Push folder proyek ke repository Git.
2. Masuk ke Vercel dan pilih **Add New > Project**.
3. Pilih repository.
4. Pada pengaturan proyek, biarkan **Framework Preset** sebagai "Other", tidak perlu **Build Command**, dan gunakan direktori root proyek sebagai **Output Directory** (atau `.`).
5. Deploy.

## Deploy ke Cloudflare Pages

1. Masuk ke Cloudflare Dashboard, buka **Workers & Pages > Create application > Pages**.
2. Hubungkan repository Git.
3. Konfigurasi build:
   - Framework preset: `None`
   - Build command: kosongkan
   - Build output directory: `/` atau `.` sesuai direktori root repository
4. Simpan dan deploy.

Untuk hasil langsung dari folder tanpa Git, gunakan opsi unggah aset langsung pada layanan yang tersedia, lalu unggah keempat file proyek.
