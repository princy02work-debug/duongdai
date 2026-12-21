import sgkList from './sach-giao-khoa.json';
import sbtList from './sach-bai-tap.json';
import audioList from './audio.json';

export interface AudioTrack {
  id: string;
  bookId: string;
  group?: string;
  title: string;
  audioPath: string;
}

export interface BookItem {
  id: string;
  volumeId: string;
  bookType: 'sgk' | 'sbt';
  titleZh: string;
  titleVi: string;
  keywords: string[];
  htmlPath?: string;
  pdfPath?: string;
  audioTracks: AudioTrack[];
}

export interface Volume {
  id: string;
  number: number;
  titleVi: string;
  titleZh: string;
  cefr: string;
  books: BookItem[];
}

const VOLUME_META: Omit<Volume, 'books'>[] = [
  { id: 'quyen-1', number: 1, titleVi: 'Quyển 1', titleZh: '當代中文課程 第一冊', cefr: 'A1–A2' },
  { id: 'quyen-2', number: 2, titleVi: 'Quyển 2', titleZh: '當代中文課程 第二冊', cefr: 'A2–B1' },
  { id: 'quyen-3', number: 3, titleVi: 'Quyển 3', titleZh: '當代中文課程 第三冊', cefr: 'B1' },
  { id: 'quyen-4', number: 4, titleVi: 'Quyển 4', titleZh: '當代中文課程 第四冊', cefr: 'B1–B2' },
  { id: 'quyen-5', number: 5, titleVi: 'Quyển 5', titleZh: '當代中文課程 第五冊', cefr: 'B2–C1' },
  { id: 'quyen-6', number: 6, titleVi: 'Quyển 6', titleZh: '當代中文課程 第六冊', cefr: 'C1' },
];

const MEDIA_BASE = (import.meta.env.VITE_MEDIA_BASE_URL || '').replace(/\/+$/, '');

function resolveMediaUrl(p?: string): string | undefined {
  if (!p) return undefined;
  if (/^https?:\/\//i.test(p)) return p;
  if (!MEDIA_BASE) return p;
  return `${MEDIA_BASE}${p.startsWith('/') ? p : `/${p}`}`;
}

export function loadCurriculum(): Volume[] {
  const audioByBook = new Map<string, AudioTrack[]>();
  for (const track of audioList as AudioTrack[]) {
    const resolvedTrack: AudioTrack = {
      ...track,
      audioPath: resolveMediaUrl(track.audioPath) || track.audioPath,
    };
    const list = audioByBook.get(track.bookId) || [];
    list.push(resolvedTrack);
    audioByBook.set(track.bookId, list);
  }

  const allBooks: BookItem[] = [
    ...(sgkList as Omit<BookItem, 'bookType' | 'audioTracks'>[]).map((item) => ({
      ...item,
      htmlPath: resolveMediaUrl(item.htmlPath),
      pdfPath: resolveMediaUrl(item.pdfPath),
      bookType: 'sgk' as const,
      audioTracks: audioByBook.get(item.id) || [],
    })),
    ...(sbtList as Omit<BookItem, 'bookType' | 'audioTracks'>[]).map((item) => ({
      ...item,
      htmlPath: resolveMediaUrl(item.htmlPath),
      pdfPath: resolveMediaUrl(item.pdfPath),
      bookType: 'sbt' as const,
      audioTracks: audioByBook.get(item.id) || [],
    })),
  ];

  return VOLUME_META.map((vol) => ({
    ...vol,
    books: allBooks.filter((b) => b.volumeId === vol.id),
  }));
}
