// Automatic + on-demand backups of the data/ folder (the SQLite database, as a
// snapshot plus a JSON copy of every collection, and settings/photos) and of
// every folder of uploaded files the records point to. Backups are plain
// directory copies under backups/<timestamp>/ — no extra dependency needed to
// create them. A ZIP of any backup can be streamed on demand for downloading
// via the browser (uses `archiver`).
//
// TO RESTORE (app stopped), copy each folder of the backup back to its place:
//   data/            → data/ (first move the live aotc.db-wal and aotc.db-shm away;
//                      data/json is a readable copy, not needed)
//   uploads/         → public/uploads/
//   document-files/  → document-files/   (ShareHub)
//   marriage-files/  → marriage-files/
//   minutes/         → minutes/          (minutes and correspondence scans)
// Each backup carries the same list in RESTORE.txt. Always COPY out of a backup
// (cp -r), never edit or move a file in it: see copyTree below.
const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const { logNotification } = require('./notifications');

const ROOT = path.join(__dirname, '..');
const DATA_DIR_LINK = path.join(ROOT, 'data');
// folder in the backup → where the live one is. Until Dec 2026 only uploads was
// here: the records of ShareHub, marriages and minutes were saved, their files not.
const FILE_FOLDERS = {
  uploads: path.join(ROOT, 'public', 'uploads'),
  'document-files': path.join(ROOT, 'document-files'),
  'marriage-files': path.join(ROOT, 'marriage-files'),
  minutes: path.join(ROOT, 'minutes'),
};
const BACKUPS_DIR = path.join(ROOT, 'backups');
const RESTORE_NOTE = `To restore this backup, stop the app and COPY each folder back to its place in the app's folder:
  data            to data            (first move the live aotc.db-wal and aotc.db-shm out of data; data/json is a readable copy, not needed)
  uploads         to public/uploads
  document-files  to document-files
  marriage-files  to marriage-files
  minutes         to minutes
Copy, do not move or edit: unchanged files are shared with the other backups.
`;

// Kept: the last backup of each of the last 14 days that have one, and the newest
// 5 whatever their day. (It was simply the newest 14, and one is made at every
// release and every restart, so a busy week of releases left only a few days.)
const KEEP_DAYS = 14;
const KEEP_LATEST = 5;
// names: 'backup-YYYYMMDD-HHMMSS', oldest first → the ones to remove.
function toPrune(names) {
  const lastOfDay = new Map();
  for (const n of names) lastOfDay.set(n.slice(7, 15), n);
  const keep = new Set([...names.slice(-KEEP_LATEST), ...[...lastOfDay.values()].slice(-KEEP_DAYS)]);
  return names.filter(n => !keep.has(n));
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function dirSize(dir) {
  let total = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? dirSize(full) : fs.statSync(full).size;
  }
  return total;
}

function timestampName() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

// On a blue-green line data/, public/uploads and backups/ are SYMLINKS to the
// shared records in /opt/aotc-track. fs.cpSync copies a symlink as a symlink,
// so the backup's "data" was a link back to the live folder — and the database
// snapshot was then written THROUGH it, over the live data/aotc.db (9 Oct
// 2026). Every path here is resolved to the real folder first.
const real = p => { try { return fs.realpathSync(p); } catch (e) { return p; } };

// Copy a folder of uploaded files, following links (statSync and copyFileSync
// both do), so the copy never contains a link to the live folder. A file that is
// the same as in the previous backup (size and time) is hard-linked to THAT
// COPY instead of written again: nineteen kept backups then hold one copy of
// each scan. The live file itself is never linked, removing a backup leaves the
// others whole, and where links do not work (a mounted drive) it is copied.
function copyTree(src, dest, prev) {
  ensureDir(dest);
  for (const name of fs.readdirSync(src)) {
    const from = path.join(src, name), to = path.join(dest, name), old = prev && path.join(prev, name);
    let st;
    try { st = fs.statSync(from); } catch (e) { if (e.code === 'ENOENT') continue; throw e; } // removed meanwhile, or a dead link
    if (st.isDirectory()) { copyTree(from, to, old); continue; }
    if (!st.isFile()) continue;
    if (old) {
      try {
        const o = fs.lstatSync(old);
        if (o.isFile() && o.size === st.size && Math.abs(o.mtimeMs - st.mtimeMs) < 2) { fs.linkSync(old, to); continue; }
      } catch (e) { /* not there, or no links here: copy */ }
    }
    try { fs.copyFileSync(from, to); fs.utimesSync(to, st.atime, st.mtime); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
}
// The newest backup in `dir` before `name`, to compare with.
function previousBackup(dir, name) {
  const names = fs.readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isDirectory() && e.name.startsWith('backup-') && e.name < name).map(e => e.name).sort();
  return names.length ? path.join(dir, names[names.length - 1]) : null;
}

function runBackup() {
  ensureDir(BACKUPS_DIR);
  const DATA_DIR = real(DATA_DIR_LINK), BACKUPS_DIR_REAL = real(BACKUPS_DIR);
  const name = timestampName();
  const dest = path.join(BACKUPS_DIR_REAL, name);
  ensureDir(dest);
  // The copy must land in a real new folder, never inside the records.
  if (real(dest).startsWith(DATA_DIR + path.sep) || real(dest) === DATA_DIR) throw new Error(`backup destination ${dest} is inside the records folder — refusing`);

  if (fs.existsSync(DATA_DIR)) {
    // The records are a SQLite database since Oct 2026 (utils/db.js). A plain
    // copy of a live database file can be torn, so the database goes in as a
    // consistent snapshot, and every collection also as JSON — readable by
    // anyone, and what scripts/sqlite-export.js would give back. The rest of
    // data/ (settings.json, member photos, the old JSON files) is copied as
    // before.
    const db = require('./db');
    const isDb = src => /\.db(-wal|-shm|-journal)?$/.test(src);
    fs.cpSync(DATA_DIR, path.join(dest, 'data'), { recursive: true, dereference: true, filter: src => !isDb(src) });
    if (fs.lstatSync(path.join(dest, 'data')).isSymbolicLink()) throw new Error('backup data folder came out as a link — refusing to write the snapshot through it');
    db.snapshot(path.join(dest, 'data', path.basename(db.DB_PATH)));
    db.exportJson(path.join(dest, 'data', 'json'));
  }
  const prev = previousBackup(BACKUPS_DIR_REAL, name);
  for (const [folder, link] of Object.entries(FILE_FOLDERS)) {
    const from = real(link);
    if (fs.existsSync(from)) copyTree(from, path.join(dest, folder), prev && path.join(prev, folder));
  }
  fs.writeFileSync(path.join(dest, 'RESTORE.txt'), RESTORE_NOTE);

  pruneOldBackups();
  mirrorOffsite(name, dest);

  const info = { name, createdAt: new Date().toISOString(), sizeBytes: dirSize(dest) };
  console.log(`[backup] created ${name} (${(info.sizeBytes / 1024).toFixed(0)} KB)`);
  return info;
}

// Off-site copy. Set BACKUP_MIRROR_DIR in .env to a path that lives on OTHER
// hardware — a mounted external/network drive, an rclone/S3 mount, or a synced
// folder (Dropbox/OneDrive/Google Drive) — so a VPS failure never loses the
// congregation's records. Never crashes the backup if the mirror is unavailable.
function mirrorOffsite(name, dest) {
  const mirror = process.env.BACKUP_MIRROR_DIR;
  if (!mirror) return;
  try {
    ensureDir(mirror);
    copyTree(dest, path.join(mirror, name), previousBackup(mirror, name));
    const entries = fs.readdirSync(mirror, { withFileTypes: true })
      .filter(e => e.isDirectory() && e.name.startsWith('backup-')).map(e => e.name).sort();
    toPrune(entries).forEach(n => fs.rmSync(path.join(mirror, n), { recursive: true, force: true }));
    console.log(`[backup] mirrored ${name} -> ${mirror}`);
  } catch (e) {
    console.error('[backup] off-site mirror failed:', e.message);
  }
}

function pruneOldBackups() {
  if (!fs.existsSync(BACKUPS_DIR)) return;
  const entries = fs.readdirSync(BACKUPS_DIR, { withFileTypes: true })
    .filter(e => e.isDirectory() && e.name.startsWith('backup-'))
    .map(e => e.name)
    .sort(); // timestamp-prefixed names sort chronologically
  toPrune(entries).forEach(name => fs.rmSync(path.join(BACKUPS_DIR, name), { recursive: true, force: true }));
}

function listBackups() {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  return fs.readdirSync(BACKUPS_DIR, { withFileTypes: true })
    .filter(e => e.isDirectory() && e.name.startsWith('backup-'))
    .map(e => {
      const full = path.join(BACKUPS_DIR, e.name);
      const stat = fs.statSync(full);
      return { name: e.name, createdAt: stat.birthtime.toISOString(), sizeBytes: dirSize(full) };
    })
    .sort((a, b) => b.name.localeCompare(a.name));
}

// Streams a ZIP of the given backup directly to an HTTP response.
function streamBackupZip(name, res) {
  const dir = path.join(BACKUPS_DIR, name);
  if (!fs.existsSync(dir)) throw new Error('Backup not found.');
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.on('error', err => { throw err; });
  archive.pipe(res);
  archive.directory(dir, false);
  archive.finalize();
}

// Runs a backup shortly after startup, then every `intervalMs` (default 24h).
// Failures are logged but never crash the app.
function scheduleAutomaticBackups(intervalMs = 24 * 60 * 60 * 1000) {
  const attempt = () => {
    try {
      runBackup();
    } catch (e) {
      console.error('[backup] failed:', e.message);
      logNotification({ level: 'error', source: 'backup', message: `Automatic backup failed: ${e.message}` });
    }
  };
  setTimeout(attempt, 60 * 1000); // small delay so it doesn't compete with server startup
  setInterval(attempt, intervalMs);
}

module.exports = { toPrune, runBackup, listBackups, streamBackupZip, scheduleAutomaticBackups, BACKUPS_DIR };
