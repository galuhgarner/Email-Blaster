# Email Blaster

Alat berbasis **Google Apps Script** dan **Google Spreadsheet** untuk mengirimkan file sertifikat dari Google Drive ke masing-masing penerima sebagai **attachment fisik email** — bukan link Google Drive.

---

## Daftar Isi

- [Latar Belakang & Solusi](#latar-belakang--solusi)
- [Prinsip Repositori](#prinsip-repositori)
- [Konsep & Alur Kerja (3 Komponen)](#konsep--alur-kerja-3-komponen)
- [Fitur Utama](#fitur-utama)
- [Struktur Folder & Kolom](#struktur-folder--kolom)
  - [Struktur Folder Google Drive](#struktur-folder-google-drive)
  - [Struktur Kolom Tab `Email Blaster`](#struktur-kolom-tab-email-blaster)
- [Installasi](#installasi)
- [Catatan & Batasan Teknis](#catatan--batasan-teknis)
- [Struktur Repositori](#struktur-repositori)

---

## Latar Belakang & Solusi

**Masalah:**  
Organisasi kampus sering membagikan sertifikat elektronik dengan mengumpulkan semua file di satu folder Google Drive lalu membagikan link folder tersebut. Akibatnya, file sertifikat menumpuk di Drive organisasi, penerima harus mencari filenya sendiri, dan link akan rusak jika organisasi menghapus file untuk menghemat ruang.

**Solusi:**  
Email Blaster mengambil file sertifikat satuan (`1.pdf`, `2.pdf`, `1.png`, dst.) dari folder `Lampiran/` lalu melampirkannya langsung sebagai **file fisik (blob attachment)** ke email masing-masing penerima. Setelah pengiriman selesai, organisasi dapat menghapus file di Drive dengan aman karena salinan fisik sudah masuk ke kotak masuk penerima.

---

## Prinsip Repositori

Repositori ini **tidak memiliki ketergantungan terhadap file, template, atau link Google Drive tertentu**. Semua pengguna dapat membangun dan menjalankan alat ini secara mandiri langsung dari *source code* dan konsep solusi yang terdokumentasi di sini.

- Tidak ada link template Google Spreadsheet atau folder eksternal yang wajib disalin.
- Tidak memerlukan backend eksternal, API key, atau *Advanced Drive Service* (Drive API v3).
- Hanya menggunakan layanan bawaan Google Apps Script (`SpreadsheetApp`, `DriveApp`, `GmailApp`).

---

## Konsep & Alur Kerja (3 Komponen)

```text
[1. Data Sertifikat] ──► [2. Platform Mail Merge] ──► [Folder Lampiran/ (1.pdf, 2.pdf, ...)]
         │                                                            │
         └──────────────► [3. Email Blaster (Main File)] ◄────────────┘
                                     │
                                     ▼
                       [Email + Attachment Fisik]
```

> **Aturan utama:** Urutan baris dan nomor urut (`No.`) **tidak boleh diubah** di sepanjang alur karena menjadi kunci pencocokan antara data penerima dan file sertifikat.

1. **Data Sertifikat** (file Spreadsheet terpisah, boleh banyak per event):
   - Kolom: `No.`, `Nama Lengkap`, `Nama Sertifikat`, `NPM`, `Email Penerima` (format `<NPM>@student.upnjatim.ac.id`), `Subject`, `Body Email`.
2. **Platform Mail Merge**:
   - Menggunakan Data Sertifikat sebagai acuan.
   - Menghasilkan file satuan bernama sesuai `No.` (mis. `1.pdf`, `2.pdf`, atau `1.png`).
3. **Email Blaster** (1 file Spreadsheet + Apps Script, mendukung banyak tab event):
   - Berjalan pada **tab yang sedang aktif** (`getActiveSheet()`).
   - Otomatis mendeteksi folder `Lampiran/` yang berada satu folder dengan file `Email Blaster`.

---

## Fitur Utama

- **Buat Template Sheet** — membuat tab baru otomatis dengan header kolom standar (`A`–`H`) siap isi.
- **Auto-Detect Folder `Lampiran/`** — tidak perlu menyalin Folder ID secara manual.
- **Pull File Lampiran** — mencocokkan kolom `No.` dengan nama file di `Lampiran/` (tanpa melihat ekstensi) lalu mengisi `Nama File` dan `Link` (hanya untuk verifikasi internal).
- **Send Email dengan Attachment Fisik** — mengirim file asli sebagai lampiran tanpa mengubah nama file dan tanpa menyertakan link Google Drive di isi email.
- **Status & Idempotency** — kolom `Status` mencegah pengiriman ganda (`sent` dilewati otomatis saat dijalankan ulang; file yang tidak ditemukan ditandai `attachment not found`).

---

## Struktur Folder & Kolom

### Struktur Folder Google Drive
```text
/Folder Kerja/
├── Email Blaster              (Google Spreadsheet + Apps Script)
├── Lampiran/                  (folder berisi 1.pdf, 2.pdf, dst.)
└── Data Sertifikat            (opsional di sini / boleh terpisah)
```

### Struktur Kolom Tab `Email Blaster`
| Kolom | Header | Keterangan |
| :---: | :--- | :--- |
| `A` | `No.` | Nomor urut dari Data Sertifikat (kunci pencocokan file). |
| `B` | `Nama File` | Diisi otomatis oleh `Pull File Lampiran` (mis. `1.pdf`, `1.png`). |
| `C` | `Link` | URL Drive untuk verifikasi internal (tidak dikirim ke penerima). |
| `D` | `Nama` | Nama lengkap atau nama sertifikat sebagai identifier. |
| `E` | `Email` | Alamat email penerima. |
| `F` | `Subject` | Subjek email. |
| `G` | `Body Email` | Isi pesan email (tanpa link Google Drive). |
| `H` | `Status` | Kosong = belum dikirim; `sent` = terkirim; `attachment not found` = file tidak ada. |

---

## Installasi

1. Buat **1 folder kerja** di Google Drive.
2. Di dalam folder tersebut, buat:
   - Subfolder bernama persis **`Lampiran`**.
   - File **Google Spreadsheet** baru (mis. `Email Blaster`).
3. Buka Spreadsheet tersebut, lalu masuk ke **Extensions → Apps Script**.
4. **Hapus seluruh kode bawaan** yang ada di editor Apps Script (fungsi kosong default `function myFunction() {}`), lalu salin seluruh source code dari [`Code.gs`](./Code.gs) ke editor tersebut dan simpan (**Ctrl+S**).
5. Tutup dan muat ulang (refresh) Spreadsheet — menu **`Email Blaster`** akan muncul di bilah menu atas.
6. Saat pertama kali menjalankan menu, berikan izin OAuth standar Google untuk Spreadsheet, Drive, dan Gmail.
7. Gunakan alur harian:
   - Klik **`Email Blaster` → `Buat Template Sheet`** untuk membuat tab event baru.
   - Salin data penerima (`No.`, `Nama`, `Email`, `Subject`, `Body Email`) dari `Data Sertifikat` ke tab tersebut.
   - Masukkan file hasil mail merge (`1.pdf`, `2.pdf`, dst.) ke folder `Lampiran/`.
   - Klik **`Email Blaster` → `Pull File Lampiran`** untuk mencocokkan file.
   - Klik **`Email Blaster` → `Send Email`** untuk mengirim sertifikat.
8. Setelah seluruh email berstatus `sent`, hapus tab sheet yang sudah selesai dan hapus file di folder `Lampiran/` secara manual.

---

## Catatan & Batasan Teknis

- **Kuota email harian:** Akun **Google Workspace** (kampus/organisasi) umumnya mendukung ~1.500 email/hari (aman untuk skala 50–150 penerima per event). Akun `@gmail.com` gratis dibatasi ~100 email/hari.
- **Ukuran attachment:** Maksimal ~25 MB per email (batas bawaan Gmail).
- **Waktu eksekusi Apps Script:** Maksimal ~6 menit per run. Karena status `sent` langsung disimpan per baris, pengiriman dapat dilanjutkan dengan aman jika berhenti di tengah jalan.
- **Pembersihan file:** Dilakukan manual oleh pengguna di Google Drive agar script tetap sederhana, aman, dan tidak memerlukan izin API tambahan.

---

## Struktur Repositori

- [`PRD.md`](./PRD.md) — Product Requirements Document (masalah, solusi, alur, dan cakupan MVP).
- [`SRS.md`](./SRS.md) — Software Requirements Specification (kebutuhan fungsional, skema kolom, edge cases, dan rencana pengujian).
- [`Code.gs`](./Code.gs) — Implementasi Google Apps Script sesuai [`SRS.md`](./SRS.md).
