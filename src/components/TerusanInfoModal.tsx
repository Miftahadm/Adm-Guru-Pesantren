import React from 'react';
import {
  BookOpenCheck,
  CalendarSync,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  Layers,
  X,
} from 'lucide-react';

interface TerusanInfoModalProps {
  open: boolean;
  context?: 'journal' | 'labu';
  onClose: () => void;
}

export const TerusanInfoModal: React.FC<TerusanInfoModalProps> = ({
  open,
  context = 'journal',
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden my-auto">
        <div className="px-5 sm:px-6 py-4 bg-emerald-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-800/80 border border-emerald-700 flex items-center justify-center shrink-0">
              <Info className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">
                Info Teknis Penggunaan Terusan Otomatis
              </h3>
              <p className="text-xs text-emerald-200 truncate">
                Panduan alur kerja {context === 'labu' ? 'Labu (Laporan Bulanan)' : 'Jurnal Mengajar'} &amp; sinkronisasi antar fitur
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-emerald-200 hover:bg-emerald-900 shrink-0"
            aria-label="Tutup panduan teknis"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs text-slate-700 dark:text-slate-300">
          <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 p-4 space-y-2">
            <div className="flex items-center gap-2 font-bold text-emerald-950 dark:text-emerald-100 text-sm">
              <CalendarSync className="w-4 h-4 text-emerald-800 dark:text-emerald-300" />
              Apa itu Fitur &ldquo;Terusan Otomatis&rdquo;?
            </div>
            <p className="leading-relaxed text-emerald-950/90 dark:text-emerald-100/90">
              <strong>Terusan Otomatis</strong> memetakan pola kegiatan KBM dan Non-Kelas yang sudah tercatat
              pada bulan pertama (baik hasil <strong>Impor Excel/CSV</strong>, input manual, maupun{' '}
              <strong>Jadwal Mengajar</strong>) ke tanggal-tanggal kalender bulan berikutnya secara otomatis
              berdasarkan kecocokan hari (Senin, Selasa, Rabu, Kamis, Jumat, Sabtu, Ahad).
            </p>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide flex items-center gap-1.5">
              <BookOpenCheck className="w-4 h-4 text-emerald-800 dark:text-emerald-300" />
              Langkah Teknis Penggunaan
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                {
                  step: '1. Siapkan Pola Bulan Sumber',
                  desc: 'Impor file Excel/CSV bulan berjalan (misal Oktober 2026) atau catat minimal 1 pekan di Jurnal/Jadwal Mengajar.',
                },
                {
                  step: '2. Atur Frekuensi Tiap Slot',
                  desc: 'Pilih "Setiap Pekan" untuk KBM rutin mingguan, "Awal Bulan Saja" untuk tugas awal bulan, atau "Lewati" untuk kegiatan insidental.',
                },
                {
                  step: '3. Kecualikan Tanggal Merah',
                  desc: 'Tambahkan tanggal libur nasional/pesantren pada daftar pengecualian agar sistem tidak membuat entri jurnal pada hari libur.',
                },
                {
                  step: '4. Terapkan & Unduh PDF/Excel',
                  desc: 'Pilih durasi 1 hingga 6 bulan ke depan. Cek pratinjau di menu Pengaturan & Preview lalu unduh Excel multi-sheet atau PDF ber-Kop Surat.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50/70 dark:bg-slate-800/60 glass:bg-white/40 p-3.5 space-y-1"
                >
                  <p className="font-bold text-slate-900 dark:text-slate-100">{item.step}</p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-4 space-y-2.5">
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-emerald-800 dark:text-emerald-300" />
              Sinkronisasi Otomatis Antar Fitur Aplikasi
            </h4>
            <ul className="space-y-1.5">
              {[
                'Impor Excel Jurnal / Labu otomatis mendaftarkan Kelas, Mata Pelajaran, dan Jenis Non-Kelas baru ke Jadwal, Absensi, Data Siswa, serta Daftar Nilai.',
                'Jumlah Murid (L / P / Total) pada Labu otomatis mengambil data santri terbaru dari menu Data Siswa.',
                'Kolom Absensi (Sakit / Izin / Alpa) pada ekspor Jurnal Mengajar dan Presentasi Siswa pada Labu otomatis terhubung dengan catatan harian di menu Absensi.',
                'Identitas Guru, Kepala Madrasah, Pengawas, serta Pengaturan Kop Gambar/Teks disimpan lokal di perangkat (Mode Offline) dan ikut terbawa saat Cadangan/Pulihkan.',
              ].map((line, i) => (
                <li key={i} className="flex items-start gap-2 leading-relaxed">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 border border-amber-200 dark:border-amber-800/70 glass:border-amber-200/80 p-3.5 flex items-start gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-amber-800 dark:text-amber-300 shrink-0 mt-0.5" />
            <p className="text-amber-950 dark:text-amber-100 leading-relaxed">
              <strong>Tips Cetak Resmi:</strong> Gunakan tombol <strong>Pengaturan &amp; Preview</strong> di
              Jurnal Mengajar maupun Labu untuk mengunggah gambar Kop Surat madrasah Anda, memilih kertas{' '}
              <strong>A4</strong> atau <strong>F4</strong>, dan memeriksa tampilan tabel sebelum mengunduh PDF/Excel.
            </p>
          </div>
        </div>

        <div className="px-5 sm:px-6 py-3.5 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border-t border-slate-200 dark:border-slate-700 glass:border-white/75 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  );
};
