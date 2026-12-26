/**
 * Email Blaster — Google Apps Script
 *
 * Mengirim file sertifikat dari subfolder Google Drive "Lampiran/"
 * sebagai attachment fisik email (tanpa mengubah nama file dan tanpa
 * menyertakan link Google Drive di isi email).
 *
 * Layanan bawaan yang digunakan (tanpa Advanced Drive Service / API key):
 * - SpreadsheetApp
 * - DriveApp
 * - GmailApp
 *
 * Mengacu pada PRD.md (v1.1) dan SRS.md (v1.0).
 */

var HEADERS = [
  'No.',
  'Nama File',
  'Link',
  'Nama',
  'Email',
  'Subject',
  'Body Email',
  'Status',
];

var COL = {
  NO: 0,
  NAMA_FILE: 1,
  LINK: 2,
  NAMA: 3,
  EMAIL: 4,
  SUBJECT: 5,
  BODY: 6,
  STATUS: 7,
};

var LAMPIRAN_FOLDER_NAME = 'Lampiran';
var STATUS_SENT = 'sent';
var STATUS_NOT_FOUND = 'attachment not found';
var TEMPLATE_PREFIX = 'Event ';

/**
 * Mendaftarkan custom menu "Email Blaster" saat Spreadsheet dibuka.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Email Blaster')
    .addItem('Buat Template Sheet', 'createTemplateSheet')
    .addItem('Pull File Lampiran', 'pullAttachmentFiles')
    .addItem('Send Email', 'sendEmails')
    .addToUi();
}

/**
 * FR-02: Membuat tab sheet baru dengan nama unik dan header standar A1:H1.
 */
function createTemplateSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetName = getUniqueSheetName_(ss, TEMPLATE_PREFIX);
  var sheet = ss.insertSheet(sheetName);

  var headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
  headerRange.setValues([HEADERS]);
  headerRange
    .setFontWeight('bold')
    .setBackground('#1a73e8')
    .setFontColor('#ffffff')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');

  sheet.setFrozenRows(1);
  sheet.setRowHeight(1, 28);

  var columnWidths = [60, 140, 240, 180, 240, 220, 320, 180];
  for (var i = 0; i < columnWidths.length; i++) {
    sheet.setColumnWidth(i + 1, columnWidths[i]);
  }

  sheet.activate();
  ss.toast(
    'Tab "' + sheetName + '" siap digunakan.',
    'Template Dibuat',
    4
  );
}

/**
 * Menghasilkan nama tab unik dengan pola "Event 1", "Event 2", dst.
 *
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {string} prefix
 * @returns {string}
 */
function getUniqueSheetName_(ss, prefix) {
  var index = 1;
  while (ss.getSheetByName(prefix + index)) {
    index++;
  }
  return prefix + index;
}

/**
 * FR-03: Mendeteksi subfolder "Lampiran" secara otomatis di parent folder
 * yang sama dengan file Spreadsheet Email Blaster.
 *
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @returns {{ folder: GoogleAppsScript.Drive.Folder, multipleFoldersFound: boolean }}
 */
function getLampiranFolder_(ss) {
  var file = DriveApp.getFileById(ss.getId());
  var parents = file.getParents();

  if (!parents.hasNext()) {
    throw new Error(
      'Parent folder tidak ditemukan. Pastikan file Email Blaster berada di dalam folder kerja yang sama dengan subfolder "' +
        LAMPIRAN_FOLDER_NAME +
        '".'
    );
  }

  var matchedFolders = [];
  while (parents.hasNext()) {
    var parent = parents.next();
    var subfolders = parent.getFoldersByName(LAMPIRAN_FOLDER_NAME);
    while (subfolders.hasNext()) {
      matchedFolders.push(subfolders.next());
    }
  }

  if (matchedFolders.length === 0) {
    throw new Error(
      'Folder "' +
        LAMPIRAN_FOLDER_NAME +
        '" tidak ditemukan di folder yang sama dengan file Email Blaster. ' +
        'Buat subfolder bernama persis "' +
        LAMPIRAN_FOLDER_NAME +
        '" lalu coba lagi.'
    );
  }

  return {
    folder: matchedFolders[0],
    multipleFoldersFound: matchedFolders.length > 1,
  };
}

/**
 * Mengambil nama file tanpa ekstensi (bagian sebelum titik terakhir).
 * Contoh: "1.pdf" -> "1", "1.PDF" -> "1", "12.sertif.png" -> "12.sertif".
 *
 * @param {string} fileName
 * @returns {string}
 */
function stripExtension_(fileName) {
  var name = String(fileName || '').trim();
  var lastDot = name.lastIndexOf('.');
  if (lastDot > 0) {
    return name.substring(0, lastDot).trim();
  }
  return name;
}

/**
 * Membaca seluruh file di dalam folder Lampiran satu kali dan memetakannya
 * berdasarkan nama file tanpa ekstensi.
 *
 * @param {GoogleAppsScript.Drive.Folder} folder
 * @returns {{ fileMap: Object<string, GoogleAppsScript.Drive.File>, duplicateKeys: string[] }}
 */
function buildFileMap_(folder) {
  var fileMap = {};
  var duplicateSet = {};
  var duplicateKeys = [];
  var files = folder.getFiles();

  while (files.hasNext()) {
    var file = files.next();
    var key = stripExtension_(file.getName());
    if (!key) {
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(fileMap, key)) {
      if (!duplicateSet[key]) {
        duplicateSet[key] = true;
        duplicateKeys.push(key);
      }
    } else {
      fileMap[key] = file;
    }
  }

  return {
    fileMap: fileMap,
    duplicateKeys: duplicateKeys,
  };
}

/**
 * Memvalidasi bahwa baris ke-1 (A1:H1) pada tab aktif sesuai dengan HEADERS.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @returns {{ valid: boolean, message: string }}
 */
function validateHeaders_(sheet) {
  if (sheet.getLastRow() < 1 || sheet.getLastColumn() < HEADERS.length) {
    return {
      valid: false,
      message:
        'Header pada tab "' +
        sheet.getName() +
        '" tidak lengkap atau tab masih kosong.\n\n' +
        'Gunakan menu "Email Blaster → Buat Template Sheet" untuk membuat tab dengan header standar:\n' +
        HEADERS.join(' | '),
    };
  }

  var actual = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  for (var i = 0; i < HEADERS.length; i++) {
    var cell = String(actual[i] || '').trim();
    if (cell !== HEADERS[i]) {
      return {
        valid: false,
        message:
          'Header kolom tidak sesuai pada tab "' +
          sheet.getName() +
          '" (kolom ke-' +
          (i + 1) +
          ').\n\n' +
          'Diharapkan: "' +
          HEADERS[i] +
          '"\n' +
          'Ditemukan: "' +
          cell +
          '"\n\n' +
          'Urutan header yang wajib:\n' +
          HEADERS.join(' | '),
      };
    }
  }

  return { valid: true, message: '' };
}

/**
 * Mengekstrak Google Drive file ID dari URL.
 * Mendukung format "/d/<ID>/" dan "?id=<ID>" / "&id=<ID>".
 *
 * @param {string} url
 * @returns {string|null}
 */
function extractFileIdFromUrl_(url) {
  var value = String(url || '').trim();
  if (!value) {
    return null;
  }

  var pathMatch = value.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (pathMatch && pathMatch[1]) {
    return pathMatch[1];
  }

  var queryMatch = value.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (queryMatch && queryMatch[1]) {
    return queryMatch[1];
  }

  return null;
}

/**
 * FR-04: Mencocokkan kolom No. pada tab aktif dengan file di folder Lampiran/
 * lalu mengisi kolom Nama File (B) dan Link (C).
 */
function pullAttachmentFiles() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getActiveSheet();

  var headerCheck = validateHeaders_(sheet);
  if (!headerCheck.valid) {
    ui.alert('Validasi Header Gagal', headerCheck.message, ui.ButtonSet.OK);
    return;
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    ui.alert(
      'Tidak Ada Data',
      'Tab "' + sheet.getName() + '" belum memiliki baris data (mulai baris 2).',
      ui.ButtonSet.OK
    );
    return;
  }

  var lampiranInfo;
  try {
    lampiranInfo = getLampiranFolder_(ss);
  } catch (err) {
    ui.alert('Folder Lampiran Tidak Ditemukan', err.message, ui.ButtonSet.OK);
    return;
  }

  var mapResult = buildFileMap_(lampiranInfo.folder);
  var fileMap = mapResult.fileMap;
  var duplicateKeys = mapResult.duplicateKeys;

  var numRows = lastRow - 1;
  var data = sheet.getRange(2, 1, numRows, HEADERS.length).getValues();

  var nameLinkUpdates = [];
  var statusUpdates = [];
  var matched = 0;
  var notFound = 0;

  for (var i = 0; i < numRows; i++) {
    var row = data[i];
    var key = String(row[COL.NO] === null || row[COL.NO] === undefined ? '' : row[COL.NO]).trim();
    var currentStatus = String(row[COL.STATUS] || '').trim();

    if (!key) {
      nameLinkUpdates.push([row[COL.NAMA_FILE], row[COL.LINK]]);
      statusUpdates.push([row[COL.STATUS]]);
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(fileMap, key)) {
      var file = fileMap[key];
      nameLinkUpdates.push([file.getName(), file.getUrl()]);
      statusUpdates.push([row[COL.STATUS]]);
      matched++;
    } else {
      nameLinkUpdates.push(['', '']);
      if (currentStatus.toLowerCase() === STATUS_SENT) {
        statusUpdates.push([row[COL.STATUS]]);
      } else {
        statusUpdates.push([STATUS_NOT_FOUND]);
      }
      notFound++;
    }
  }

  sheet.getRange(2, COL.NAMA_FILE + 1, numRows, 2).setValues(nameLinkUpdates);
  sheet.getRange(2, COL.STATUS + 1, numRows, 1).setValues(statusUpdates);
  SpreadsheetApp.flush();

  var summary =
    'Proses Pull File selesai pada tab "' +
    sheet.getName() +
    '".\n\n' +
    '• Dicocokkan: ' +
    matched +
    '\n' +
    '• Tidak ditemukan: ' +
    notFound;

  if (lampiranInfo.multipleFoldersFound) {
    summary +=
      '\n\n⚠ Peringatan: Ditemukan lebih dari satu folder bernama "' +
      LAMPIRAN_FOLDER_NAME +
      '". Script menggunakan folder pertama. Rapikan agar hanya ada 1 folder.';
  }

  if (duplicateKeys.length > 0) {
    summary +=
      '\n\n⚠ Peringatan Duplikat Nomor File:\n' +
      'Ditemukan lebih dari 1 file dengan nomor yang sama (mis. beda ekstensi): ' +
      duplicateKeys.join(', ') +
      '. Harap verifikasi manual di folder "' +
      LAMPIRAN_FOLDER_NAME +
      '".';
  }

  ui.alert('Ringkasan Pull File Lampiran', summary, ui.ButtonSet.OK);
}

/**
 * Mencari file lampiran dari kolom Link (diutamakan) atau fallback ke fileMap.
 *
 * @param {string} linkUrl
 * @param {string} noKey
 * @param {Object<string, GoogleAppsScript.Drive.File>} fileMap
 * @returns {{ file: GoogleAppsScript.Drive.File|null, errorStatus: string|null }}
 */
function resolveAttachmentFile_(linkUrl, noKey, fileMap) {
  var fileId = extractFileIdFromUrl_(linkUrl);
  if (fileId) {
    try {
      var fileById = DriveApp.getFileById(fileId);
      if (fileById && !fileById.isTrashed()) {
        return { file: fileById, errorStatus: null };
      }
    } catch (err) {
      var msg = String(err && err.message ? err.message : err);
      if (msg.toLowerCase().indexOf('access') !== -1 || msg.toLowerCase().indexOf('permission') !== -1) {
        return { file: null, errorStatus: 'error: access denied' };
      }
      // Jika file dari Link tidak ditemukan, coba fallback ke fileMap
    }
  }

  if (fileMap && noKey && Object.prototype.hasOwnProperty.call(fileMap, noKey)) {
    return { file: fileMap[noKey], errorStatus: null };
  }

  return { file: null, errorStatus: STATUS_NOT_FOUND };
}

/**
 * Memotong pesan error agar kolom Status tetap rapi.
 *
 * @param {string} message
 * @returns {string}
 */
function formatErrorStatus_(message) {
  var clean = String(message || 'terjadi kesalahan').replace(/\s+/g, ' ').trim();
  if (clean.length > 120) {
    clean = clean.substring(0, 117) + '...';
  }
  return 'error: ' + clean;
}

/**
 * Memformat daftar nomor baris agar ringkas di dialog alert.
 * Contoh: [2, 3, 4] -> "baris 2, 3, 4" (maksimal 10 baris ditampilkan).
 *
 * @param {number[]} rows
 * @param {number=} maxShown
 * @returns {string}
 */
function formatRowList_(rows, maxShown) {
  var limit = maxShown || 10;
  if (rows.length <= limit) {
    return 'baris ' + rows.join(', ');
  }
  return (
    'baris ' +
    rows.slice(0, limit).join(', ') +
    ', ... (+' +
    (rows.length - limit) +
    ' lainnya)'
  );
}

/**
 * FR-05 & FR-06: Mengirim email beserta attachment fisik (blob asli tanpa rename
 * dan tanpa link Drive di body) untuk setiap baris berstatus kosong pada tab aktif.
 */
function sendEmails() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getActiveSheet();

  var headerCheck = validateHeaders_(sheet);
  if (!headerCheck.valid) {
    ui.alert('Validasi Header Gagal', headerCheck.message, ui.ButtonSet.OK);
    return;
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    ui.alert(
      'Tidak Ada Data',
      'Tab "' + sheet.getName() + '" belum memiliki baris data untuk dikirim.',
      ui.ButtonSet.OK
    );
    return;
  }

  var numRows = lastRow - 1;
  var data = sheet.getRange(2, 1, numRows, HEADERS.length).getValues();

  var candidateCount = 0;
  var sentRows = [];
  var notFoundRows = [];
  var errorRows = [];
  var missingNoRows = [];
  var missingEmailRows = [];
  var missingBothRows = [];

  for (var c = 0; c < numRows; c++) {
    var rowNumCheck = c + 2;
    var cNo = String(data[c][COL.NO] === null || data[c][COL.NO] === undefined ? '' : data[c][COL.NO]).trim();
    var cEmail = String(data[c][COL.EMAIL] || '').trim();
    var cStatus = String(data[c][COL.STATUS] || '').trim();
    var cStatusLower = cStatus.toLowerCase();

    if (cStatus === '' && cNo && cEmail) {
      candidateCount++;
      continue;
    }

    if (cStatus !== '') {
      if (cStatusLower === STATUS_SENT) {
        sentRows.push(rowNumCheck);
      } else if (cStatusLower === STATUS_NOT_FOUND) {
        notFoundRows.push(rowNumCheck);
      } else {
        errorRows.push(rowNumCheck);
      }
      continue;
    }

    // Status kosong tetapi No. dan/atau Email belum lengkap
    var hasAnyData =
      cNo !== '' ||
      cEmail !== '' ||
      String(data[c][COL.NAMA_FILE] || '').trim() !== '' ||
      String(data[c][COL.LINK] || '').trim() !== '' ||
      String(data[c][COL.NAMA] || '').trim() !== '' ||
      String(data[c][COL.SUBJECT] || '').trim() !== '' ||
      String(data[c][COL.BODY] || '').trim() !== '';

    if (!hasAnyData) {
      continue;
    }

    if (!cNo && !cEmail) {
      missingBothRows.push(rowNumCheck);
    } else if (!cNo) {
      missingNoRows.push(rowNumCheck);
    } else {
      missingEmailRows.push(rowNumCheck);
    }
  }

  if (candidateCount === 0) {
    var details = [];
    if (sentRows.length > 0) {
      details.push('• Sudah terkirim (sent): ' + formatRowList_(sentRows));
    }
    if (notFoundRows.length > 0) {
      details.push('• File tidak ditemukan (attachment not found): ' + formatRowList_(notFoundRows));
    }
    if (errorRows.length > 0) {
      details.push('• Status error / lainnya: ' + formatRowList_(errorRows));
    }
    if (missingBothRows.length > 0) {
      details.push('• No. dan Email kosong: ' + formatRowList_(missingBothRows));
    }
    if (missingNoRows.length > 0) {
      details.push('• No. kosong: ' + formatRowList_(missingNoRows));
    }
    if (missingEmailRows.length > 0) {
      details.push('• Email kosong: ' + formatRowList_(missingEmailRows));
    }

    var noCandidateMsg =
      'Tidak ada baris yang siap dikirim pada tab "' + sheet.getName() + '".';
    if (details.length > 0) {
      noCandidateMsg +=
        '\n\nRincian baris:\n' +
        details.join('\n') +
        '\n\nPastikan No. dan Email terisi serta kosongkan kolom Status jika ingin mengirim ulang.';
    }

    ui.alert('Tidak Ada Email untuk Dikirim', noCandidateMsg, ui.ButtonSet.OK);
    return;
  }

  var confirmation = ui.alert(
    'Konfirmasi Pengiriman Email',
    'Tab aktif: "' +
      sheet.getName() +
      '"\n' +
      'Jumlah email yang akan diproses (Status kosong): ' +
      candidateCount +
      '\n\n' +
      'File akan dikirim sebagai attachment fisik tanpa link Google Drive. Lanjutkan?',
    ui.ButtonSet.YES_NO
  );

  if (confirmation !== ui.Button.YES) {
    return;
  }

  var fileMap = {};
  var multipleFoldersFound = false;
  var lampiranError = null;
  try {
    var lampiranInfo = getLampiranFolder_(ss);
    multipleFoldersFound = lampiranInfo.multipleFoldersFound;
    fileMap = buildFileMap_(lampiranInfo.folder).fileMap;
  } catch (err) {
    lampiranError = err.message;
  }

  // Jika folder Lampiran tidak ada dan ada kandidat tanpa Link, hentikan lebih awal
  if (lampiranError) {
    var needsFallback = false;
    for (var k = 0; k < numRows; k++) {
      var kNo = String(data[k][COL.NO] === null || data[k][COL.NO] === undefined ? '' : data[k][COL.NO]).trim();
      var kEmail = String(data[k][COL.EMAIL] || '').trim();
      var kStatus = String(data[k][COL.STATUS] || '').trim();
      var kLink = String(data[k][COL.LINK] || '').trim();
      if (kStatus === '' && kNo && kEmail && !extractFileIdFromUrl_(kLink)) {
        needsFallback = true;
        break;
      }
    }
    if (needsFallback) {
      ui.alert('Folder Lampiran Tidak Ditemukan', lampiranError, ui.ButtonSet.OK);
      return;
    }
  }

  var sentCount = 0;
  var skippedSentCount = 0;
  var notFoundCount = 0;
  var failedCount = 0;

  for (var i = 0; i < numRows; i++) {
    var row = data[i];
    var rowNum = i + 2;
    var status = String(row[COL.STATUS] || '').trim();

    if (status !== '') {
      if (status.toLowerCase() === STATUS_SENT) {
        skippedSentCount++;
      } else if (status.toLowerCase() === STATUS_NOT_FOUND) {
        notFoundCount++;
      } else {
        failedCount++;
      }
      continue;
    }

    var noKey = String(row[COL.NO] === null || row[COL.NO] === undefined ? '' : row[COL.NO]).trim();
    var email = String(row[COL.EMAIL] || '').trim();
    if (!noKey || !email) {
      continue;
    }

    var subject = String(row[COL.SUBJECT] || '');
    var body = String(row[COL.BODY] || '');
    var linkUrl = String(row[COL.LINK] || '').trim();

    var resolved = resolveAttachmentFile_(linkUrl, noKey, fileMap);
    if (!resolved.file) {
      sheet.getRange(rowNum, COL.STATUS + 1).setValue(resolved.errorStatus);
      SpreadsheetApp.flush();
      if (resolved.errorStatus === STATUS_NOT_FOUND) {
        notFoundCount++;
      } else {
        failedCount++;
      }
      continue;
    }

    try {
      var blob = resolved.file.getBlob();
      GmailApp.sendEmail(email, subject, body, {
        attachments: [blob],
      });
      sheet.getRange(rowNum, COL.STATUS + 1).setValue(STATUS_SENT);
      SpreadsheetApp.flush();
      sentCount++;
    } catch (err) {
      var errMessage = err && err.message ? err.message : String(err);
      sheet.getRange(rowNum, COL.STATUS + 1).setValue(formatErrorStatus_(errMessage));
      SpreadsheetApp.flush();
      failedCount++;
    }
  }

  var summary =
    'Pengiriman email selesai pada tab "' +
    sheet.getName() +
    '".\n\n' +
    '• Terkirim: ' +
    sentCount +
    '\n' +
    '• Dilewati (sudah sent): ' +
    skippedSentCount +
    '\n' +
    '• Attachment Not Found: ' +
    notFoundCount +
    '\n' +
    '• Gagal / Dilewati lainnya: ' +
    failedCount;

  if (multipleFoldersFound) {
    summary +=
      '\n\n⚠ Peringatan: Ditemukan lebih dari satu folder "' +
      LAMPIRAN_FOLDER_NAME +
      '". Script menggunakan folder pertama.';
  }

  ui.alert('Ringkasan Pengiriman Email', summary, ui.ButtonSet.OK);
}
