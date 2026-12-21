import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'src', 'data');

fs.mkdirSync(DATA_DIR, { recursive: true });

function walkFiles(dir, baseDir = dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, baseDir));
    } else {
      results.push(path.relative(baseDir, full));
    }
  }
  return results;
}

function toWebPath(prefix, relPath) {
  const parts = relPath.split(path.sep).map((seg) => encodeURIComponent(seg));
  return `${prefix}/${parts.join('/')}`;
}

function normalizeText(str) {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function detectVolumeNumber(relPath) {
  const norm = normalizeText(relPath);
  const patterns = [
    /(?:quyen|tap|book|vol|volume|q|b)\s*[-_ ]*([1-6])\b/,
    /\b([1-6])\s*(?:-\s*sgk|-\s*sbt)/,
    /(?:^|\/)([1-6])(?:\.[^/]+|\/)/,
  ];
  for (const re of patterns) {
    const m = norm.match(re);
    if (m) return Number(m[1]);
  }
  return null;
}

function detectBookType(relPath, defaultType = 'sgk') {
  const norm = normalizeText(relPath);
  if (/(bai\s*tap|sbt|workbook|wb|作業)/.test(norm)) return 'sbt';
  if (/(giao\s*khoa|sgk|textbook|課本)/.test(norm)) return 'sgk';
  return defaultType;
}

function naturalCompare(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

const VOLUME_TITLES_ZH = {
  1: '當代中文課程 第一冊',
  2: '當代中文課程 第二冊',
  3: '當代中文課程 第三冊',
  4: '當代中文課程 第四冊',
  5: '當代中文課程 第五冊',
  6: '當代中文課程 第六冊',
};

function scanBooks(folderName, bookType) {
  const dir = path.join(PUBLIC_DIR, folderName);
  const files = walkFiles(dir).filter((f) => /\.(html?|pdf)$/i.test(f));
  const byVol = new Map();

  for (const rel of files) {
    const volNum = detectVolumeNumber(rel);
    if (!volNum) continue;
    const entry = byVol.get(volNum) || {};
    const webUrl = toWebPath(`/${folderName}`, rel);
    if (/\.html?$/i.test(rel)) entry.htmlPath = webUrl;
    if (/\.pdf$/i.test(rel)) entry.pdfPath = webUrl;
    byVol.set(volNum, entry);
  }

  const labelVi = bookType === 'sgk' ? 'Sách giáo khoa' : 'Sách bài tập';
  const labelZh = bookType === 'sgk' ? '課本' : '學生作業簿';

  return [1, 2, 3, 4, 5, 6].map((num) => {
    const found = byVol.get(num) || {};
    const item = {
      id: `quyen-${num}-${bookType}`,
      volumeId: `quyen-${num}`,
      titleZh: `${VOLUME_TITLES_ZH[num]} · ${labelZh}`,
      titleVi: `${labelVi} Quyển ${num}`,
      keywords: [`quyển ${num}`, bookType, labelVi.toLowerCase()],
    };
    if (found.htmlPath) item.htmlPath = found.htmlPath;
    if (found.pdfPath) item.pdfPath = found.pdfPath;
    if (!item.htmlPath && !item.pdfPath) {
      item.pdfPath = `/${folderName}/quyen-${num}.pdf`;
    }
    return item;
  });
}

function scanAudio() {
  const dir = path.join(PUBLIC_DIR, 'audio');
  const files = walkFiles(dir)
    .filter((f) => /\.(mp3|wav|m4a|ogg)$/i.test(f))
    .sort(naturalCompare);

  const tracks = [];
  let counter = 1;

  for (const rel of files) {
    const volNum = detectVolumeNumber(rel);
    if (!volNum) continue;
    const bookType = detectBookType(rel, 'sgk');
    const bookId = `quyen-${volNum}-${bookType}`;
    const segments = rel.split(path.sep);
    const fileName = segments[segments.length - 1];
    const parentFolder = segments.length >= 2 ? segments[segments.length - 2] : '';

    // Nhận diện thư mục bài con (VD: 01, 02 ... 15) hoặc file nằm trực tiếp trong Quyển X (VD: 00.mp3)
    let group = 'Mở đầu';
    if (/^\d{1,2}$/.test(parentFolder)) {
      group = `Bài ${parentFolder.padStart(2, '0')}`;
    } else if (/^(bai|lesson|l)\s*\d+/i.test(normalizeText(parentFolder))) {
      group = parentFolder;
    }

    tracks.push({
      id: `${bookId}-a${counter++}`,
      bookId,
      group,
      title: fileName,
      audioPath: toWebPath('/audio', rel),
    });
  }

  return tracks;
}

const hasSgkFiles = walkFiles(path.join(PUBLIC_DIR, 'sach-giao-khoa')).some((f) => /\.(html?|pdf)$/i.test(f));
const hasSbtFiles = walkFiles(path.join(PUBLIC_DIR, 'sach-bai-tap')).some((f) => /\.(html?|pdf)$/i.test(f));
const sgkJson = scanBooks('sach-giao-khoa', 'sgk');
const sbtJson = scanBooks('sach-bai-tap', 'sbt');
const audioJson = scanAudio();

// Chỉ ghi đè file JSON khi thư mục local thực sự có file (an toàn khi deploy lên Vercel/Pages dùng Tigris)
if (hasSgkFiles) {
  fs.writeFileSync(path.join(DATA_DIR, 'sach-giao-khoa.json'), JSON.stringify(sgkJson, null, 2), 'utf8');
}
if (hasSbtFiles) {
  fs.writeFileSync(path.join(DATA_DIR, 'sach-bai-tap.json'), JSON.stringify(sbtJson, null, 2), 'utf8');
}
if (audioJson.length > 0) {
  fs.writeFileSync(path.join(DATA_DIR, 'audio.json'), JSON.stringify(audioJson, null, 2), 'utf8');
}

console.log(
  `[scan-library] SGK: ${sgkJson.length} quyển | SBT: ${sbtJson.length} quyển | Audio quét được: ${audioJson.length} file`
);
