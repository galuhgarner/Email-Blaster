# PRD: Email Blaster

## 1. Latar Belakang & Masalah
Organisasi kampus seringkali dihadapkan pada permasalahan membagikan sertifikat elektronik baik kepada peserta ataupun panitia. Namun, cara yang paling sering dilakukan adalah memasukkan semua sertifikat ke dalam satu folder Google Drive lalu membagikan link folder tersebut kepada semua orang.

Akibatnya:
- File sertifikat mengendap dan memenuhi kapasitas Google Drive organisasi, padahal yang membutuhkan file tersebut bukan lagi organisasi, melainkan penerima.
- Penerima harus mencari file sertifikatnya sendiri di dalam folder berisi banyak file.
- Jika organisasi menghapus file di Drive untuk menghemat ruang, link yang sudah dibagikan menjadi rusak dan penerima kehilangan akses.

## 2. Solusi
Membuat **Email Blaster** yang dapat mengambil file dari Google Drive dan mengirimkannya sebagai **attachment file** langsung di email (bukan link atau lampiran Google Drive). Dengan demikian:
- File sertifikat secara fisik ikut terkirim bersama email dan tersimpan di kotak masuk/penyimpanan penerima.
- Organisasi dapat dengan aman menghapus salinan sertifikat dari Google Drive setelah pengiriman selesai.

## 3. Tujuan & Metrik Keberhasilan
- **Tujuan utama:** Mengotomatiskan pengiriman file sertifikat personal dari Google Drive ke masing-masing penerima sebagai attachment email.
- **Metrik keberhasilan (MVP):**
  - 100% file yang cocok dengan data penerima terkirim sebagai attachment (bukan link Drive).
  - Organisasi mendapat laporan status pengiriman per penerima (berhasil/gagal).
  - Mengurangi waktu kerja panitia dalam membagikan sertifikat secara manual.

## 4. Target Pengguna
- **Pengurus / Panitia Organisasi Kampus** (Admin event, divisi sekretariat/kesekretariatan, atau humas) yang bertugas mendistribusikan sertifikat peserta dan panitia.

## 5. Pipeline & Arsitektur Data (3 Komponen Utama)
Alur kerja bergantung pada **satu patokan urutan yang sama (`No.`)**. Urutan data **tidak boleh diubah** di sepanjang pipeline karena Data Sertifikat, hasil Mail Merge, dan Email Blaster tersinkronisasi berdasarkan nomor urut tersebut.

```text
[1. Data Sertifikat] ──► [2. Platform Mail Merge] ──► [Folder Google Drive (1.pdf, 2.pdf, ...)]
         │                                                            │
         └──────────────► [3. Email Blaster (Main File)] ◄────────────┘
                                     │
                                     ▼
                         [Gmail Attachment ke Penerima]
```

### 5.1 Struktur Folder Google Drive
Dalam satu folder kerja utama:
```text
/Folder Event atau Kerja/
├── Email Blaster (Google Spreadsheet + Apps Script)   ← 1 file, bisa punya banyak tab event
├── Lampiran/                                         ← terdeteksi otomatis oleh script
└── Data Sertifikat (opsional di sini / bisa terpisah) ← boleh banyak (1 per event)
```
- **Data Sertifikat** dan **Email Blaster** adalah **2 file Spreadsheet berbeda**. `Data Sertifikat` boleh banyak (1 per event), sedangkan `Email Blaster` cukup **1 file** yang di dalamnya user bisa membuat **banyak sheet/tab pengiriman** sekaligus (mis. 3 tab untuk 3 event berbeda) tanpa harus setting ulang satu per satu.
- Script selalu berjalan pada **sheet (tab) yang sedang aktif/terbuka** saat itu (`getActiveSheet()`).
- Folder `Lampiran/` dideteksi **otomatis** oleh script berdasarkan lokasinya yang berada satu folder dengan file `Email Blaster`, sehingga user tidak perlu menyalin Folder ID.

### 5.2 Data Sertifikat (Sumber Acuan — per Event)
Berisi data master penerima sekaligus acuan untuk proses mail merge:

| Kolom | Keterangan |
| :--- | :--- |
| `No.` | Nomor urut. Tidak memiliki makna bisnis, tetapi **kunci utama** untuk identifikasi & sinkronisasi file nantinya. |
| `Nama Lengkap` | Nama lengkap resmi penerima. |
| `Nama Sertifikat` | Nama yang diperpendek sesuai kapasitas layout sertifikat. |
| `NPM` | Nomor Induk Mahasiswa. |
| `Email Penerima` | Email kampus penerima dengan format `<NPM>@student.upnjatim.ac.id`. |
| `Subject` | Subjek email. |
| `Body Email` | Isi pesan email. |

### 5.3 Platform Mail Merge
- Menggunakan **Data Sertifikat** sebagai sumber data.
- Menghasilkan file sertifikat satuan dengan penamaan sesuai `No.`, misalnya `1.pdf`, `2.pdf`, dst. (atau format gambar seperti `1.png`).
- File hasil mail merge disimpan ke dalam **folder `Lampiran/`** di Google Drive.
- **Aturan penting:** Urutan baris dan penamaan file **tidak boleh diubah** agar tetap sinkron dengan Data Sertifikat dan Email Blaster.

### 5.4 Email Blaster (Main File — Multi-Tab Sheet)
1 file Google Spreadsheet yang menyatu dengan Google Apps Script. User dapat membuat beberapa tab sheet pengiriman sekaligus; semua fungsi (pull file, kirim email, hapus) dijalankan pada **tab yang sedang aktif**.

| Kolom | Keterangan |
| :--- | :--- |
| `No.` | Disalin dari kolom `No.` di Data Sertifikat. Menjadi patokan untuk *pull* `file_id` di Drive (`No.` = nama file tanpa ekstensi). |
| `Nama File` | Hasil *pull* dari Drive berupa nama file beserta formatnya (mis. `1.pdf` atau `1.png`). |
| `Link` | Link masing-masing file di Google Drive (untuk referensi/verifikasi internal panitia, **bukan** untuk dibagikan ke penerima). |
| `Nama` | Nama lengkap atau nama sertifikat sebagai identifier (dan opsional untuk personalisasi subject/body email). |
| `Email` | Email penerima (disalin/direferensikan dari `Email Penerima` di Data Sertifikat). |
| `Subject` | Subjek email. |
| `Body Email` | Isi pesan email (dapat dikustomisasi dengan nama penerima). **Tidak mengandung link Google Drive** karena file dikirim langsung sebagai attachment fisik. |
| `Status` | Kosong = belum dikirim, `sent` = sudah dikirim, `attachment not found` = file tidak ditemukan di folder `Lampiran/`. Mencegah pengiriman ganda jika proses berhenti di tengah jalan. |

## 6. Alur Penggunaan (High-Level User Flow)
1. Panitia menyiapkan file **Data Sertifikat** untuk event tersebut (`No.`, `Nama Lengkap`, `Nama Sertifikat`, `NPM`, `Email Penerima`, `Subject`, `Body Email`).
2. Panitia menjalankan **Mail Merge** menggunakan Data Sertifikat sehingga menghasilkan file `1.pdf`, `2.pdf`, dst. dan menyimpannya ke **folder `Lampiran/`** di dalam folder yang sama dengan `Email Blaster`.
3. Panitia membuka (atau membuat tab baru di) file **Email Blaster**, lalu menyalin data penerima (`No.`, `Nama`, `Email`, `Subject`, `Body Email`) dari **Data Sertifikat** dengan urutan yang sama persis.
4. Pada tab yang sedang aktif, panitia menjalankan **Pull File / Sync Drive** — script otomatis mendeteksi folder `Lampiran/` di folder yang sama, mencocokkan file berdasarkan kolom `No.`, lalu mengisi kolom `Nama File` dan `Link`.
5. Panitia memverifikasi kelengkapan data (nomor urut cocok, format file benar, subject/body tidak memuat link Drive).
6. Pada tab yang sedang aktif, panitia menjalankan perintah **Send Email**.
7. Untuk setiap baris yang kolom `Status`-nya **kosong**:
   - Jika file lampiran ditemukan: script mengambil file dari Google Drive sebagai blob (attachment fisik) **tanpa mengubah nama file** (tetap `1.pdf`, `1.png`, dst.), mengirim email, lalu menulis `sent` pada kolom `Status`.
   - Jika file lampiran **tidak ditemukan**: script menulis `attachment not found` pada kolom `Status` dan melanjutkan ke baris berikutnya.
8. Jika eksekusi terhenti di tengah jalan (mis. timeout/error), panitia cukup menjalankan ulang **Send Email** pada tab tersebut — baris yang sudah berstatus `sent` akan dilewati otomatis.
9. Setelah selesai, panitia cukup menghapus sendiri tab sheet yang sudah tidak dipakai serta menghapus file di folder `Lampiran/` secara manual.
10. Untuk event baru, panitia cukup menekan tombol/menu **Buat Template Sheet** agar otomatis dibuatkan tab baru dengan header kolom siap isi.

## 7. Cakupan Fitur (MVP)
- **Tombol `Buat Template Sheet`:** Membuat sheet/tab baru secara otomatis dengan struktur header kolom lengkap (`No.`, `Nama File`, `Link`, `Nama`, `Email`, `Subject`, `Body Email`, `Status`) siap diisi oleh user.
- **Eksekusi Berbasis Tab Aktif:** Semua aksi (`Pull File`, `Send Email`) bekerja pada sheet yang sedang dibuka (`getActiveSheet()`), sehingga mendukung banyak event sekaligus dalam satu file Spreadsheet.
- **Auto-Detect Folder `Lampiran/`:** Mencari folder `Lampiran` secara otomatis di parent folder yang sama dengan file `Email Blaster` (tanpa copy-paste Folder ID).
- **Pull File ID dari Google Drive:** Membaca isi folder `Lampiran/` dan mencocokkan file (`1.pdf`, `1.png`, dst.) berdasarkan kolom `No.`, lalu mengisi `Nama File` dan `Link`.
- **Personalisasi Email:** Dukungan `Subject` dan `Body Email` per baris (termasuk kustomisasi nama penerima).
- **Pengiriman Email dengan Attachment Fisik:** Mengirim file langsung sebagai blob attachment (`GmailApp`/`MailApp`) dengan **nama file asli (tanpa rename)** dan **tanpa link Drive di body email**.
- **Idempotency & Error Status via Kolom `Status`:**
  - Kosong → diproses.
  - `sent` → dilewati (mencegah duplikasi).
  - `attachment not found` → ditandai jika file tidak ditemukan, proses tetap berlanjut ke baris berikutnya.

## 8. Non-Goals (Di Luar Cakupan MVP)
- Generator/desain sertifikat otomatis / menggantikan platform mail merge.
- Hapus otomatis/melalui script untuk file di Google Drive maupun baris di Spreadsheet (`Delete Sent` / `Delete All`) — pembersihan dilakukan manual oleh user agar lebih sederhana, cepat, dan aman tanpa izin API tambahan.
- Rename otomatis file attachment saat pengiriman.
- Sistem manajemen event lengkap atau pendaftaran peserta.

## 9. Pertimbangan Teknis
- **Platform:** **Google Apps Script** murni (tanpa perlu mengaktifkan Advanced Drive Service / Drive API v3) yang terintegrasi langsung dengan **Google Spreadsheet** (multi-tab, berbasis active sheet).
- **Skala Penerima:** ~**50–150 penerima** per event.
- **Pengiriman Email:** Menggunakan layanan email bawaan Google Apps Script (`GmailApp` / `MailApp`) melalui **akun Google Workspace organisasi yang dikelola kampus** (mayoritas penerima juga di domain `@student.upnjatim.ac.id`).
  - *Catatan kuota:* Akun Google Workspace memiliki batas ~1.500 email/hari, sehingga kapasitas 50–150 penerima per event sangat aman dalam satu kali pengiriman.
  - *Catatan ukuran:* Batas total ukuran attachment per email Gmail ~25 MB.
  - *Catatan waktu eksekusi Apps Script:* Batas eksekusi ~6 menit per run. Dengan menandai `sent` di tiap baris secara langsung, pengiriman dapat dilanjutkan dengan aman jika terkena timeout.
- **Keamanan & Privasi:**
  - Berjalan di dalam ekosistem Google milik organisasi (tanpa server pihak ketiga).
  - Hanya menggunakan scope standar bawaan `SpreadsheetApp`, `DriveApp`, dan `GmailApp`/`MailApp` — mudah di-copy dan dipakai ulang oleh pengurus periode berikutnya tanpa setup API tambahan.
  - File sertifikat dikirim langsung dari Drive sebagai attachment fisik tanpa disimpan permanen di server eksternal.

## 10. Status Dokumen
PRD v1.1 sudah **lengkap & disepakati**. Langkah berikutnya yang dapat dilakukan:
- Menyusun `SRS.md` (spesifikasi teknis rinci, urutan kolom pasti, pseudocode fungsi, dan penanganan edge case), atau
- Langsung membuat implementasi kode **Google Apps Script** (`Code.gs`, custom menu, dan panduan setup).
