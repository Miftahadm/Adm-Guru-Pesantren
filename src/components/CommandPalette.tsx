import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckSquare,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  HardDriveDownload,
  HeartHandshake,
  Home,
  Layers,
  Moon,
  PlayCircle,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { AppDatabase, NavTab } from '../types';
import { UiThemeMode } from '../utils/uiTheme';

interface CommandPaletteProps {
  open: boolean;
  db: AppDatabase;
  onClose: () => void;
  onNavigate: (tab: NavTab) => void;
  onOpenProfile: () => void;
  onSyncCloud?: () => void;
  canSyncCloud?: boolean;
  uiTheme?: UiThemeMode;
  onChangeUiTheme?: (mode: UiThemeMode) => void;
}

interface PaletteItem {
  id: string;
  group: 'Aksi Cepat' | 'Menu Fitur' | 'Data Santri';
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords?: string;
  action: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  db,
  onClose,
  onNavigate,
  onOpenProfile,
  onSyncCloud,
  canSyncCloud = false,
  uiTheme,
  onChangeUiTheme,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(id);
  }, [open]);

  const classMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of db.classes) map.set(c.id, c.name);
    return map;
  }, [db.classes]);

  const baseItems = useMemo<PaletteItem[]>(() => {
    const go = (tab: NavTab) => () => {
      onNavigate(tab);
      onClose();
    };

    const list: PaletteItem[] = [
      {
        id: 'act_profile',
        group: 'Aksi Cepat',
        title: 'Edit Biodata & Kelas',
        subtitle: db.profile.fullName || 'Atur identitas guru dan daftar kelas',
        icon: UserCog,
        keywords: 'profil akun foto nip nama guru',
        action: () => {
          onOpenProfile();
          onClose();
        },
      },
    ];

    if (canSyncCloud && onSyncCloud) {
      list.push({
        id: 'act_sync',
        group: 'Aksi Cepat',
        title: 'Sinkronkan Data Cloud Sekarang',
        subtitle: 'Tarik dan simpan perubahan lintas perangkat',
        icon: RefreshCw,
        keywords: 'cloud sync online simpan',
        action: () => {
          onSyncCloud();
          onClose();
        },
      });
    }

    if (onChangeUiTheme) {
      list.push(
        {
          id: 'act_theme_default',
          group: 'Aksi Cepat',
          title: 'Gaya Tampilan: Default (Terang)',
          subtitle: uiTheme === 'default' ? 'Sedang aktif' : 'Gunakan tema putih-emerald standar',
          icon: Sun,
          keywords: 'tema theme terang light default gaya',
          action: () => {
            onChangeUiTheme('default');
            onClose();
          },
        },
        {
          id: 'act_theme_dark',
          group: 'Aksi Cepat',
          title: 'Gaya Tampilan: Dark Mode',
          subtitle: uiTheme === 'dark' ? 'Sedang aktif' : 'Gunakan latar gelap malam',
          icon: Moon,
          keywords: 'tema theme gelap dark malam gaya',
          action: () => {
            onChangeUiTheme('dark');
            onClose();
          },
        },
        {
          id: 'act_theme_glass',
          group: 'Aksi Cepat',
          title: 'Gaya Tampilan: Glassmorphism',
          subtitle: uiTheme === 'glass' ? 'Sedang aktif' : 'Gunakan efek kaca buram transparan',
          icon: Layers,
          keywords: 'tema theme kaca glass glassmorphism buram gaya',
          action: () => {
            onChangeUiTheme('glass');
            onClose();
          },
        }
      );
    }

    list.push(
      {
        id: 'nav_dashboard',
        group: 'Menu Fitur',
        title: 'Beranda',
        subtitle: 'Ringkasan harian, jadwal terdekat, dan pengumuman',
        icon: Home,
        keywords: 'home dashboard awal',
        action: go('dashboard'),
      },
      {
        id: 'nav_schedule',
        group: 'Menu Fitur',
        title: 'Jadwal Mengajar',
        subtitle: `${db.schedules.filter((s) => s.active).length} jadwal aktif & alarm suara`,
        icon: CalendarDays,
        keywords: 'jam pelajaran bel pengingat',
        action: go('schedule'),
      },
      {
        id: 'nav_attendance',
        group: 'Menu Fitur',
        title: 'Absensi Santri',
        subtitle: 'Catat hadir, sakit, izin, alpa per kelas',
        icon: CheckSquare,
        keywords: 'presensi kehadiran',
        action: go('attendance'),
      },
      {
        id: 'nav_grades',
        group: 'Menu Fitur',
        title: 'Daftar Nilai & Remedial',
        subtitle: 'Tugas, PH, UTS, UAS, dan tindak lanjut KKM',
        icon: Award,
        keywords: 'rapor evaluasi skor kkm',
        action: go('grades'),
      },
      {
        id: 'nav_journal',
        group: 'Menu Fitur',
        title: 'Jurnal Mengajar',
        subtitle: `${db.journals.length} catatan kegiatan & lampiran foto`,
        icon: BookOpen,
        keywords: 'agenda laporan harian kbm non kelas',
        action: go('journal'),
      },
      {
        id: 'nav_labu',
        group: 'Menu Fitur',
        title: 'Labu (Laporan Bulanan)',
        subtitle: `${(db.labuEntries || []).length} baris rekap bulanan`,
        icon: ClipboardList,
        keywords: 'rekap bulan impor terusan',
        action: go('labu'),
      },
      {
        id: 'nav_perangkat',
        group: 'Menu Fitur',
        title: 'Perangkat Ajar & RPP',
        subtitle: `${(db.perangkatAjar || []).length} dokumen Prota, Promes & RPP`,
        icon: BookMarked,
        keywords: 'modul kurikulum silabus',
        action: go('perangkat'),
      },
      {
        id: 'nav_banksoal',
        group: 'Menu Fitur',
        title: 'Bank Soal & Kisi-Kisi',
        subtitle: `${(db.questionBank || []).length} butir soal UH, PTS & PAS`,
        icon: FileCheck2,
        keywords: 'ujian hots kartu soal',
        action: go('banksoal'),
      },
      {
        id: 'nav_students',
        group: 'Menu Fitur',
        title: 'Data Santri',
        subtitle: `${db.students.length} santri di ${db.classes.length} kelas`,
        icon: Users,
        keywords: 'siswa nis bsi impor excel json',
        action: go('students'),
      },
      {
        id: 'nav_konseling',
        group: 'Menu Fitur',
        title: 'Konseling, Adab & Tahfidz',
        subtitle: `${(db.counselingRecords || []).length} catatan pembinaan santri`,
        icon: HeartHandshake,
        keywords: 'disiplin prestasi poin wa wali',
        action: go('konseling'),
      },
      {
        id: 'nav_kalender',
        group: 'Menu Fitur',
        title: 'Kaldik Pondok',
        subtitle: `${(db.academicCalendar || []).length} agenda kalender akademik`,
        icon: Calendar,
        keywords: 'libur ujian tanggal',
        action: go('kalender'),
      },
      {
        id: 'nav_supervisi',
        group: 'Menu Fitur',
        title: 'Supervisi PKG & Arsip SK',
        subtitle: `${(db.teacherArchives || []).length} arsip SK & sertifikat guru`,
        icon: ClipboardCheck,
        keywords: 'penilaian kinerja dokumen',
        action: go('supervisi'),
      },
      {
        id: 'nav_extracurricular',
        group: 'Menu Fitur',
        title: 'Ekskul & Les',
        subtitle: `${db.extracurriculars.length} program aktif`,
        icon: Sparkles,
        keywords: 'ekstrakurikuler halaqah',
        action: go('extracurricular'),
      },
      {
        id: 'nav_reminders',
        group: 'Menu Fitur',
        title: 'Catatan & Pengingat',
        subtitle: `${db.reminders.filter((r) => r.active).length} pengingat aktif`,
        icon: Bell,
        keywords: 'memo tugas alarm',
        action: go('reminders'),
      },
      {
        id: 'nav_reports',
        group: 'Menu Fitur',
        title: 'Rekap & Portofolio',
        subtitle: 'Cetak laporan resmi PDF & Excel',
        icon: FileSpreadsheet,
        keywords: 'ekspor bundel print',
        action: go('reports'),
      },
      {
        id: 'nav_backup',
        group: 'Menu Fitur',
        title: 'Cadangan & Sync 2 Arah',
        subtitle: 'Ekspor/pulihkan file cadangan & sinkronisasi GitHub',
        icon: HardDriveDownload,
        keywords: 'backup restore json',
        action: go('backup'),
      },
      {
        id: 'nav_guide',
        group: 'Menu Fitur',
        title: 'Petunjuk Penggunaan',
        subtitle: 'Panduan audio-visual setiap fitur aplikasi',
        icon: PlayCircle,
        keywords: 'tutorial bantuan cara pakai',
        action: go('guide'),
      }
    );

    return list;
  }, [db, onNavigate, onOpenProfile, onClose, onSyncCloud, canSyncCloud, uiTheme, onChangeUiTheme]);

  const filteredItems = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const matchedMenus = q
      ? baseItems.filter((item) => {
          const haystack = `${item.title} ${item.subtitle} ${item.keywords || ''}`.toLowerCase();
          return haystack.includes(q);
        })
      : baseItems;

    if (!q || q.length < 2) return matchedMenus;

    const matchedStudents: PaletteItem[] = db.students
      .filter((s) => {
        const clsName = classMap.get(s.classId) || '';
        return (
          s.name.toLowerCase().includes(q) ||
          (s.nis || '').toLowerCase().includes(q) ||
          clsName.toLowerCase().includes(q)
        );
      })
      .slice(0, 6)
      .map((s) => ({
        id: `stu_${s.id}`,
        group: 'Data Santri',
        title: s.name,
        subtitle: `${classMap.get(s.classId) || 'Kelas'}${s.nis ? ` · NIS ${s.nis}` : ''} · ${s.gender === 'L' ? 'Putra' : 'Putri'}`,
        icon: Users,
        action: () => {
          onNavigate('students');
          onClose();
        },
      }));

    return [...matchedMenus, ...matchedStudents];
  }, [baseItems, classMap, db.students, onClose, onNavigate, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filteredItems.length ? (prev + 1) % filteredItems.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredItems.length ? (prev - 1 + filteredItems.length) % filteredItems.length : 0
        );
      } else if (e.key === 'Enter' && filteredItems[activeIndex]) {
        e.preventDefault();
        filteredItems[activeIndex].action();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, filteredItems, activeIndex, onClose]);

  if (!open) return null;

  const groups: Array<'Aksi Cepat' | 'Menu Fitur' | 'Data Santri'> = [
    'Aksi Cepat',
    'Menu Fitur',
    'Data Santri',
  ];

  let runningIndex = -1;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-start justify-center p-4 pt-16 sm:pt-24"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian cepat menu dan santri"
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/75 glass:backdrop-blur-2xl border border-slate-200 dark:border-slate-700 glass:border-white/85 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 glass:border-white/70">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari fitur, menu, tema, atau nama santri..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="w-7 h-7 rounded-lg hover:bg-slate-100 glass:hover:bg-white/70 dark:hover:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center"
              aria-label="Bersihkan pencarian"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 rounded-md border border-slate-200 glass:border-white/75 dark:border-slate-700 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 glass:hover:bg-white/65 dark:hover:bg-slate-800"
          >
            Esc
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto py-2">
          {filteredItems.length === 0 ? (
            <div className="py-10 px-4 text-center">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Tidak ditemukan</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Coba kata kunci lain seperti &ldquo;absensi&rdquo;, &ldquo;nilai&rdquo;, &ldquo;dark mode&rdquo;, atau nama santri.
              </p>
            </div>
          ) : (
            groups.map((groupName) => {
              const items = filteredItems.filter((item) => item.group === groupName);
              if (items.length === 0) return null;
              return (
                <div key={groupName} className="mb-1 last:mb-0">
                  <p className="px-4 py-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    {groupName}
                  </p>
                  {items.map((item) => {
                    runningIndex += 1;
                    const idx = runningIndex;
                    const Icon = item.icon;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={item.action}
                        className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-100 glass:bg-white/80 glass:text-emerald-950'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 glass:hover:bg-white/65 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              isActive
                                ? 'bg-emerald-800 text-white dark:bg-emerald-600'
                                : 'bg-slate-100 glass:bg-white/52 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">{item.title}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{item.subtitle}</p>
                          </div>
                        </div>
                        <ChevronRight
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-300 dark:text-slate-600'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
