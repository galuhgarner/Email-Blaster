# SRS: Email Blaster

**Versi:** 1.0  
**Status:** Draft Siap Implementasi  
**Referensi:** [PRD.md](./PRD.md) (v1.1)

---

## 1. Pendahuluan

### 1.1 Tujuan
Dokumen **Software Requirements Specification (SRS)** ini menjabarkan spesifikasi fungsional, non-fungsional, struktur data, antarmuka pengguna, dan penanganan *edge case* untuk aplikasi **Email Blaster** berbasis **Google Apps Script** yang terintegrasi dengan **Google Spreadsheet**. Dokumen ini menjadi acuan langsung untuk penulisan kode (`Code.gs`) dan pengujian sistem.

### 1.2 Ruang Lingkup
Sistem ini bertugas:
1. Membuat tab sheet baru siap pakai dari template standar.
2. Mendeteksi folder `Lampiran/` secara otomatis (satu folder dengan file `Email Blaster`).
3. Mencocokkan nomor urut (`No.`) pada tab aktif dengan nama file hasil mail merge (`1.pdf`, `2.pdf`, `1.png`, dst.) lalu mengisi kolom `Nama File` dan `Link`.
4. Mengirim email ke masing-masing penerima dengan **file fisik sebagai attachment** (bukan link Google Drive), tanpa mengubah nama file asli.
5. Menjaga idempotency pengiriman menggunakan kolom `Status` (`""`, `sent`, `attachment not found`).

Di luar ruang lingkup:
- Pembuatan desain / proses mail merge sertifikat.
- Fitur hapus otomatis / tombol hapus file Drive maupun baris Sheet.
- Rename otomatis file attachment.

### 1.3 Definisi & Istilah
| Istilah | Definisi |
| :--- | :--- |
| **Tab Aktif** | Sheet yang sedang dibuka oleh pengguna di Google Spreadsheet (`SpreadsheetApp.getActiveSheet()`). |
| **Folder Kerja** | Folder Google Drive tempat file `Email Blaster` dan subfolder `Lampiran/` berada. |
| **Attachment Fisik** | File biner (blob) yang dilampirkan langsung ke email melalui `GmailApp`/`MailApp`, bukan URL Google Drive. |
| **Idempotency** | Menjalankan ulang proses pengiriman tidak akan mengirim email ganda ke baris yang sudah berstatus `sent`. |

---

## 2. Deskripsi Umum Sistem

### 2.1 Arsitektur & Alur Data
```text
/Folder Kerja/
├── Email Blaster (Spreadsheet + Code.gs)
│   ├── Tab Event A  (active sheet saat dijalankan)
│   ├── Tab Event B
│   └── ...
├── Lampiran/
│   ├── 1.pdf
│   ├── 2.pdf
│   └── ...
└── Data Sertifikat (opsional di sini / boleh terpisah, 1 file per event)
```

### 2.2 Ketergantungan & OAuth Scopes
Sistem hanya menggunakan layanan bawaan **Google Apps Script** (tanpa Advanced Drive Service / Drive API v3 maupun server eksternal):
- `SpreadsheetApp` — membaca/menulis data sheet, membuat tab template, dan menampilkan menu/dialog UI.
- `DriveApp` — mencari parent folder, folder `Lampiran/`, membaca daftar file, dan mengambil `Blob` file.
- `GmailApp` (atau `MailApp`) — mengirim email beserta attachment fisik.

### 2.3 Asumsi Sistem
- Organisasi menggunakan akun **Google Workspace kampus** (kuota harian ~1.500 email/hari), mayoritas penerima berdomain `@student.upnjatim.ac.id`.
- Jumlah penerima per event sekitar **50–150 orang**.
- Urutan baris antara `Data Sertifikat`, file di `Lampiran/`, dan tab di `Email Blaster` dijaga konsisten oleh pengguna berdasarkan kolom `No.`.
- Nama file di `Lampiran/` mengikuti pola `<No.>.<ekstensi>` (contoh: `1.pdf`, `2.png`).

---

## 3. Spesifikasi Antarmuka & Struktur Data

### 3.1 Custom Menu Google Spreadsheet
Saat Spreadsheet dibuka (`onOpen()`), sistem menambahkan menu **`Email Blaster`** dengan item:
1. **`Buat Template Sheet`** → menjalankan `createTemplateSheet()`
2. **`Pull File Lampiran`** → menjalankan `pullAttachmentFiles()`
3. **`Send Email`** → menjalankan `sendEmails()`

### 3.2 Skema Kolom Tab `Email Blaster`
Baris ke-1 adalah **header** (wajib persis seperti berikut), data dimulai dari baris ke-2:

| Kolom | Index (0-based) | Nama Header | Tipe | Sumber | Keterangan |
| :---: | :---: | :--- | :--- | :--- | :--- |
| `A` | `0` | `No.` | String/Number | User (salin dari Data Sertifikat) | Kunci pencocokan nama file di `Lampiran/` (tanpa ekstensi). |
| `B` | `1` | `Nama File` | String | Script (`Pull File`) | Nama file lengkap + ekstensi (mis. `1.pdf`, `1.png`). |
| `C` | `2` | `Link` | URL String | Script (`Pull File`) | URL Google Drive file untuk verifikasi internal panitia. |
| `D` | `3` | `Nama` | String | User | Nama lengkap atau nama sertifikat sebagai identifier. |
| `E` | `4` | `Email` | Email String | User (salin dari Data Sertifikat) | Alamat email tujuan (`<NPM>@student.upnjatim.ac.id`). |
| `F` | `5` | `Subject` | String | User | Subjek email (bisa berbeda per baris). |
| `G` | `6` | `Body Email` | String | User | Isi pesan email (tanpa link Google Drive). |
| `H` | `7` | `Status` | String | Script (`Pull`/`Send`) | Kosong = belum dikirim; `sent` = berhasil; `attachment not found` = file tidak ada. |

### 3.3 Referensi Skema `Data Sertifikat` (File Terpisah)
Dokumen eksternal milik panitia per event (tidak diakses langsung oleh script):
`No.` | `Nama Lengkap` | `Nama Sertifikat` | `NPM` | `Email Penerima` | `Subject` | `Body Email`

---

## 4. Kebutuhan Fungsional

### FR-01: Inisialisasi Menu (`onOpen`)
- Sistem **harus** menampilkan menu `Email Blaster` di bilah menu Google Spreadsheet setiap kali file dibuka.
- Menu berisi 3 aksi utama: `Buat Template Sheet`, `Pull File Lampiran`, dan `Send Email`.

### FR-02: Pembuatan Template Sheet (`createTemplateSheet`)
- Sistem **harus** membuat tab sheet baru di dalam file `Email Blaster` saat menu diklik.
- Nama tab otomatis unik (mis. `Event 1`, `Event 2`, dst., atau format dengan timestamp/nomor agar tidak bentrok dengan nama tab yang sudah ada).
- Baris ke-1 **harus** diisi 8 header kolom standar (`No.`, `Nama File`, `Link`, `Nama`, `Email`, `Subject`, `Body Email`, `Status`) dengan format rapi (tebal/bold, freeze row 1).
- Tab yang baru dibuat langsung diaktifkan agar pengguna dapat segera menempelkan data.

### FR-03: Deteksi Otomatis Folder `Lampiran/` (`getLampiranFolder`)
- Sistem **harus** menemukan parent folder tempat file `Email Blaster` disimpan menggunakan `DriveApp.getFileById(ss.getId()).getParents()`.
- Dari parent folder tersebut, sistem **harus** mencari subfolder bernama persis `Lampiran` (`getFoldersByName('Lampiran')`).
- Jika parent folder tidak ditemukan (mis. file hanya ada di My Drive tanpa folder khusus, atau tidak ada akses) atau subfolder `Lampiran` tidak ditemukan, sistem **harus** menghentikan proses dan menampilkan pesan peringatan yang jelas ke pengguna.

### FR-04: Pull File Lampiran (`pullAttachmentFiles`)
- Sistem **harus** berjalan hanya pada **tab yang sedang aktif** (`getActiveSheet()`).
- Sistem memvalidasi bahwa header pada tab aktif sesuai dengan skema (`No.`, `Nama File`, `Link`, dst.).
- Sistem membaca seluruh file di dalam folder `Lampiran/` **satu kali** dan memetakannya ke objek/Map berdasarkan **nama file tanpa ekstensi** (contoh: `1.pdf` → key `"1"`, `2.png` → key `"2"`).
- Untuk setiap baris data (mulai baris 2) yang kolom `No.`-nya tidak kosong:
  - Jika key `String(no).trim()` ditemukan di Map:
    - Tulis `file.getName()` ke kolom `B` (`Nama File`).
    - Tulis `file.getUrl()` ke kolom `C` (`Link`).
  - Jika tidak ditemukan:
    - Kosongkan (atau biarkan kosong) kolom `B` dan `C`.
    - Tulis `attachment not found` ke kolom `H` (`Status`) apabila status sebelumnya bukan `sent`.
- Sistem menampilkan dialog ringkasan jumlah file yang **berhasil dicocokkan** dan yang **tidak ditemukan**.

### FR-05: Pengiriman Email dengan Attachment Fisik (`sendEmails`)
- Sistem **harus** berjalan hanya pada **tab yang sedang aktif**.
- Sebelum mulai mengirim, sistem menampilkan dialog konfirmasi (`YES_NO`) yang menyebutkan nama tab aktif dan jumlah baris berstatus kosong yang akan dikirim.
- Untuk setiap baris data (mulai baris 2):
  1. Jika kolom `Status` sudah bernilai `sent` (case-insensitive), **lewati** baris tersebut.
  2. Jika kolom `No.` atau `Email` kosong, **lewati** baris tersebut.
  3. Cari file attachment:
     - Utamakan mengambil `fileId` dari kolom `C` (`Link`) dengan ekstraksi ID URL Drive, **atau** fallback mencocokkan `No.` dari Map folder `Lampiran/` jika kolom `Link` belum terisi.
     - Jika file tidak ditemukan / tidak dapat diakses → tulis `attachment not found` pada kolom `H` (`Status`), lalu lanjut ke baris berikutnya.
  4. Ambil file sebagai blob (`file.getBlob()`) **tanpa mengubah nama file asli**.
  5. Kirim email menggunakan `GmailApp.sendEmail(email, subject, body, { attachments: [blob] })`.
     - Pastikan **tidak ada** link Google Drive yang ditambahkan otomatis oleh script ke body email.
  6. Jika pengiriman berhasil → **langsung** tulis `sent` ke kolom `H` (`Status`) dan panggil `SpreadsheetApp.flush()` agar status tersimpan seketika (mencegah pengiriman ganda jika script berhenti/timeout).
  7. Jika terjadi error pengiriman pada satu baris → catat pesan error singkat di kolom `H` (mis. `error: <pesan>`) atau log error dan lanjutkan ke baris berikutnya.
- Setelah selesai, tampilkan ringkasan jumlah: **Terkirim**, **Dilewati (`sent`)**, **Attachment Not Found**, dan **Gagal Lainnya**.

### FR-06: Penanganan Status & Idempotency
| Nilai Kolom `Status` | Arti | Perilaku Saat `Send Email` Dijalankan |
| :--- | :--- | :--- |
| `""` (kosong) | Belum dikirim | Diproses untuk dikirim. |
| `sent` | Sudah berhasil dikirim | **Dilewati** (tidak dikirim ulang). |
| `attachment not found` | File tidak ditemukan di `Lampiran/` | Bisa dicek ulang / dilewati sampai file dilengkapi lalu status dikosongkan. |
| `error: ...` | Terjadi kegagalan lain (mis. email invalid) | Dilewati agar user memperbaiki data lalu mengosongkan status sebelum kirim ulang. |

---

## 5. Kebutuhan Non-Fungsional

- **NFR-01 — Portabilitas & Nol Setup Tambahan:** Tidak membutuhkan Advanced Service, API key, atau backend eksternal. Ketika file `Email Blaster` diduplikasi oleh pengurus baru, cukup salin ke folder berisi `Lampiran/` dan beri izin OAuth standar.
- **NFR-02 — Keamanan & Privasi:** Hanya menggunakan scope minimum (`SpreadsheetApp`, `DriveApp`, `GmailApp`). Tidak ada file sertifikat atau kredensial yang disimpan di layanan pihak ketiga.
- **NFR-03 — Ketahanan terhadap Timeout (6 Menit):** Karena Apps Script membatasi eksekusi ~6 menit per run, penulisan status `sent` dilakukan **per baris** diikuti `SpreadsheetApp.flush()`. Untuk 50–150 email, jika terjadi timeout, pengguna cukup menjalankan ulang `Send Email` tanpa risiko dobel kirim.
- **NFR-04 — Batas Ukuran & Kuota:**
  - Total ukuran attachment per email tidak melebihi batas Gmail (~25 MB).
  - Kuota pengiriman Google Workspace kampus (~1.500 email/hari) mencukupi untuk kebutuhan 50–150 email per event.
- **NFR-05 — Kejelasan Feedback:** Semua aksi menampilkan notifikasi ringkas (alert/toast) dalam Bahasa Indonesia yang mudah dipahami panitia non-teknis.

---

## 6. Penanganan Edge Cases

| Skenario / Edge Case | Perilaku yang Diharapkan |
| :--- | :--- |
| Folder `Lampiran/` tidak ada | Tampilkan alert error dan hentikan proses tanpa mengubah data sheet. |
| Ada lebih dari satu folder bernama `Lampiran` di parent folder yang sama | Tampilkan peringatan kepada pengguna (gunakan folder pertama atau minta user merapikan agar hanya ada 1). |
| Format file campuran (mis. `1.pdf` dan `2.png`) | Keduanya didukung selama nama file tanpa ekstensi sesuai `No.`. |
| Ekstensi file huruf besar (`1.PDF`) | Pencocokan hanya mengambil bagian sebelum titik terakhir (ekstensi tidak memengaruhi key `"1"`). |
| Ada dua file berbeda ekstensi dengan nomor sama (`1.pdf` dan `1.png`) | Saat `Pull File`, tampilkan peringatan duplikat nomor file agar user memverifikasi manual. |
| Pengguna menjalankan `Pull File` atau `Send Email` pada tab kosong / header salah | Tampilkan alert validasi header dan batalkan eksekusi. |
| Script dijalankan ulang setelah selesai / timeout | Baris berstatus `sent` dilewati otomatis; tidak ada duplikasi email. |
| Kolom `Link` kosong saat `Send Email` langsung ditekan | Script tetap mencoba mencocokkan file lewat folder `Lampiran/` berdasarkan `No.`; jika tidak ada, tandai `attachment not found`. |
| File ada di Drive tapi tidak dapat diakses (permission error) | Tandai status dengan `attachment not found` / `error: access denied` tanpa menghentikan baris lain. |

---

## 7. Kontrak Fungsi (Gambaran Implementasi `Code.gs`)

```text
onOpen()
  └─ Daftarkan menu "Email Blaster":
       - Buat Template Sheet  -> createTemplateSheet()
       - Pull File Lampiran   -> pullAttachmentFiles()
       - Send Email           -> sendEmails()

createTemplateSheet()
  └─ Tentukan nama tab unik ("Event 1", "Event 2", ...)
  └─ insertSheet(name) -> tulis header A1:H1 -> bold + freeze row 1 -> aktifkan sheet

getLampiranFolder_()
  └─ Ambil parent folder dari Spreadsheet aktif
  └─ Cari subfolder bernama "Lampiran"
  └─ Return Folder (atau throw Error jika tidak ditemukan)

buildFileMap_(folder)
  └─ Iterasi folder.getFiles()
  └─ Key = nama file tanpa ekstensi (mis. "1.pdf" -> "1")
  └─ Return { fileMap, duplicateKeys }

validateHeaders_(sheet)
  └─ Pastikan A1:H1 cocok dengan HEADERS

extractFileIdFromUrl_(url)
  └─ Ekstrak file ID dari URL Drive (/d/<ID>/ atau id=<ID>)

pullAttachmentFiles()
  └─ Validasi active sheet & header
  └─ folder = getLampiranFolder_()
  └─ { fileMap, duplicateKeys } = buildFileMap_(folder)
  └─ Update kolom B (Nama File), C (Link), dan H ("attachment not found" bila tidak ada & bukan "sent")
  └─ Tampilkan ringkasan hasil

sendEmails()
  └─ Validasi active sheet & header
  └─ Hitung kandidat (Status kosong) -> dialog konfirmasi YES_NO
  └─ Siapkan fallback fileMap dari getLampiranFolder_()
  └─ Loop tiap baris:
       - Skip jika Status == "sent" atau No./Email kosong
       - Resolve file (dari Link atau fallback fileMap)
       - Jika tidak ada -> Status = "attachment not found", lanjut
       - GmailApp.sendEmail(email, subject, body, { attachments: [file.getBlob()] })
       - Status = "sent"; SpreadsheetApp.flush()
  └─ Tampilkan ringkasan hasil
```

---

## 8. Rencana Pengujian (MVP Test Cases)

| ID | Skenario Uji | Langkah | Hasil yang Diharapkan |
| :--- | :--- | :--- | :--- |
| `TC-01` | Buat template sheet | Klik menu `Buat Template Sheet` 2x | Terbentuk 2 tab baru dengan nama unik dan header `A1:H1` lengkap. |
| `TC-02` | Auto-detect `Lampiran/` sukses | Taruh `Email Blaster` & folder `Lampiran/` di folder yang sama, jalankan `Pull File Lampiran` | File terdeteksi otomatis tanpa input Folder ID. |
| `TC-03` | Auto-detect `Lampiran/` gagal | Hapus/rename folder `Lampiran/`, jalankan `Pull File Lampiran` | Muncul peringatan bahwa folder `Lampiran` tidak ditemukan; sheet tidak rusak. |
| `TC-04` | Pencocokan file & format campuran | Isi `1.pdf` dan `2.png` di `Lampiran/`, data baris `No.` 1, 2, 3 | Baris 1 & 2 terisi `Nama File` + `Link`; baris 3 berstatus `attachment not found`. |
| `TC-05` | Kirim email dengan attachment fisik | Jalankan `Send Email` pada data uji 3 baris | Penerima 1 & 2 menerima email dengan attachment asli bernama `1.pdf` dan `2.png` (tanpa link Drive). Status menjadi `sent`. |
| `TC-06` | Idempotency (anti dobel) | Jalankan `Send Email` kedua kalinya pada tab yang sama | Baris berstatus `sent` dilewati; tidak ada email ganda terkirim. |
| `TC-07` | Multi-tab event | Siapkan 2 tab (`Event 1`, `Event 2`), jalankan `Send Email` di `Event 2` | Hanya baris di `Event 2` yang dikirim; `Event 1` tidak tersentuh. |
