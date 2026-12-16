import "server-only";
import { NAMA_BULAN, formatTanggalJam, tanggalIsoWIB } from "@/lib/format";
import { warnaSelisih } from "@/lib/warna-persen";
import { headerKolom, type Blok, type Kolom, type Lembar, type Sel, type SpesifikasiExcel } from "@/lib/excel-spec";
import { rekapRealisasiPpl } from "@/lib/realisasi-ppl";
import { sinkronTerakhir, teksSinkron } from "@/lib/sinkron";
import { KOLOM_DINAS, KOLOM_PROV, ambilLaporan, ambilTargetPmAasRinci, pmAasPerKec, daftarDesa, daftarKecamatan, laporanBulan, ringkasanWilayah, semuaJenisPadi, semuaLaporanTersaring, rekapDinas, rekapProvinsiPadi, type Komoditas, type RincianKom, type Supa } from "@/lib/data";

/**
 * Spesifikasi Excel yang dipakai bersama oleh tombol unduh (/api/unduh, sesi login) dan
 * API v1 (/api/v1/unduh, kunci API untuk bot). Satu sumber format → isi file selalu sama.
 * Pemeriksaan hak akses dilakukan pemanggil.
 */

/** [dari, sampai] inklusif (YYYY-MM-DD) → rentang ISO [dari 00:00, sampai+1 00:00) WIB. */
export function rentangTanggal(dari: string, sampai: string) {
  const akhir = new Date(`${sampai}T00:00:00+07:00`);
  akhir.setUTCDate(akhir.getUTCDate() + 1);
  return { dari: `${dari}T00:00:00+07:00`, sampai: `${tanggalIsoWIB(akhir)}T00:00:00+07:00` };
}

/** "2026-11-17" → "17 November 2026" */
export function tanggalPanjang(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${NAMA_BULAN[m - 1]} ${y}`;
}

/** Lembar tabel sederhana: header + data + (opsional) total. */
export function lembarTabel(
  nama: string, judul: string, info: string[], kolom: Kolom[], data: Sel[][],
  total?: { nilai: Sel[]; gabung?: number }, extra?: Partial<Lembar>,
): Lembar {
  const blok: Blok[] = [headerKolom(kolom), { t: "data", baris: data }];
  if (total) blok.push({ t: "total", ...total });
  return { nama, judul, info, kolom, blok, ...extra };
}

// ─── Laporan LTT (data mentah) ────────────────────────────────────────────────

/**
 * kecId = id kecamatan di database (null = semua kecamatan).
 * Filter opsional (metode, jenisId, desaId, cari) sama dengan tabel di halaman Laporan LTT,
 * sehingga isi Excel = isi tabel yang sedang disaring.
 */
export async function specLaporan(
  s: Supa,
  f: {
    dari: string; sampai: string; komoditas: Komoditas | null; kecId: number | null;
    metode?: string | null; jenisId?: number | null; desaId?: number | null; cari?: string | null;
  },
): Promise<SpesifikasiExcel> {
  const { dari, sampai, komoditas, kecId } = f;
  const [kecs, semuaDesa, daftarJenis] = await Promise.all([daftarKecamatan(s), daftarDesa(s), semuaJenisPadi(s)]);
  const desaKec = kecId ? semuaDesa.filter((d) => d.kecamatan_id === kecId) : semuaDesa;
  const desaPilih = f.desaId ? desaKec.find((d) => d.id === f.desaId) ?? null : null;
  const desaIds = desaPilih ? [desaPilih.id] : kecId ? desaKec.map((d) => d.id) : null;
  const metode = f.metode && ["Regular", "PM AAS"].includes(f.metode) ? f.metode : null;
  // Jenis LTT hanya berlaku untuk Padi
  const jenisPilih = komoditas === "Padi" && f.jenisId ? daftarJenis.find((j) => j.id === f.jenisId) ?? null : null;
  const cari = f.cari?.trim() || null;

  const data = await semuaLaporanTersaring(
    s,
    {
      ...rentangTanggal(dari, sampai), komoditas, metode, desaIds, cari,
      jenis: jenisPilih ? { id: jenisPilih.id, termasukTanpaJenis: /^ltt reguler$/i.test(jenisPilih.nama.trim()) } : null,
    },
    kecs,
    semuaDesa,
  );
  const namaKec = kecId ? (kecs.find((k) => k.id === kecId)?.nama ?? "") : "Semua Kecamatan";
  const info = [
    `Periode: ${dari} s/d ${sampai}`,
    [
      desaPilih && `Desa: ${desaPilih.nama}`,
      jenisPilih && `Jenis LTT: ${jenisPilih.nama}`,
      metode && `Metode: ${metode}`,
      cari && `Pencarian: "${cari}"`,
    ].filter(Boolean).join(" | "),
  ].filter(Boolean);

  const kolom: Kolom[] = [
    { judul: "No", lebar: 5, jenis: "bulat" },
    { judul: "Tanggal Laporan", lebar: 20 },
    { judul: "Nama Penyuluh", lebar: 24 },
    { judul: "Kecamatan", lebar: 18 },
    { judul: "Desa", lebar: 18 },
    { judul: "Komoditas", lebar: 11 },
    { judul: "Jenis LTT", lebar: 16 },
    { judul: "Lahan Bera (Ha)", lebar: 12, jenis: "angka" },
    { judul: "Olah Lahan (Ha)", lebar: 12, jenis: "angka" },
    { judul: "Luas Tanam (Ha)", lebar: 12, jenis: "angka" },
    { judul: "Luas Panen (Ha)", lebar: 12, jenis: "angka" },
    { judul: "Metode Penanaman", lebar: 14 },
    { judul: "Keterangan", lebar: 28 },
    { judul: "Status e-Pusluh", lebar: 18 },
  ];
  const sum = (fn: (l: (typeof data)[number]) => number) => data.reduce((a, l) => a + fn(l), 0);
  return {
    namaFile: ["Laporan", namaKec, desaPilih?.nama ?? "", komoditas ?? "", jenisPilih?.nama ?? "", metode ?? "", `${dari}_sd_${sampai}`],
    lembar: [
      lembarTabel(
        "Laporan LTT",
        `LAPORAN LTT ${komoditas?.toUpperCase() ?? "SEMUA KOMODITAS"} — ${namaKec.toUpperCase()}`,
        info,
        kolom,
        data.map((l, i) => [
          i + 1, formatTanggalJam(l.waktu), l.pelapor, l.kecamatan, l.desa, l.komoditas, l.jenis ?? "-",
          l.bera, l.olah, l.tanam, l.panen, l.metode ?? "-", l.keterangan ?? "", l.status ?? "-",
        ]),
        { nilai: ["TOTAL", "", "", "", "", "", "", sum((l) => l.bera), sum((l) => l.olah), sum((l) => l.tanam), sum((l) => l.panen), "", "", ""], gabung: 7 },
        { beku: { y: 5 } },
      ),
    ],
  };
}

// ─── Rekap LTT format Dinas ───────────────────────────────────────────────────

/** Periode: satu bulan ({ tahun, bulan }) atau satu hari ({ tanggal: "YYYY-MM-DD" }). */
export type PeriodeDinas = { tahun: number; bulan: number } | { tanggal: string };

export async function specRekapDinas(s: Supa, periode: PeriodeDinas): Promise<SpesifikasiExcel> {
  const [kecs, sinkron] = await Promise.all([daftarKecamatan(s), sinkronTerakhir()]);
  const harian = "tanggal" in periode;
  const laporan = harian
    ? await ambilLaporan(s, rentangTanggal(periode.tanggal, periode.tanggal), kecs)
    : await laporanBulan(s, periode.tahun, periode.bulan, kecs);
  const rows = rekapDinas(kecs, laporan);
  const nG = KOLOM_DINAS.length;
  const labelPeriode = harian ? tanggalPanjang(periode.tanggal) : `${NAMA_BULAN[periode.bulan - 1]} ${periode.tahun}`;

  const kolom: Kolom[] = [
    { judul: "NO", lebar: 5, jenis: "bulat" },
    { judul: "KECAMATAN", lebar: 22 },
    ...Array.from({ length: nG * 2 }, () => ({ judul: "", lebar: 12, jenis: "angka" as const })),
  ];
  const grup = KOLOM_DINAS.map((g) => g.label.toUpperCase());
  const nilai = (b: (typeof rows)[number]) => KOLOM_DINAS.flatMap(({ kunci }) => [b[kunci].tanam, b[kunci].panen]);
  const total = Array.from({ length: nG * 2 }, (_, c) => rows.reduce((a, b) => a + nilai(b)[c], 0));
  /** Sel data bernilai 0 diberi latar merah muda (sama dengan rekap bot lama) supaya kecamatan yang belum ada realisasinya menonjol. */
  const NOL_BG = "FFFF9E9E";
  const sel = (x: number): Sel => (x ? x : { v: 0, bg: NOL_BG });

  return {
    namaFile: ["Rekap_LTT", harian ? periode.tanggal : `${NAMA_BULAN[periode.bulan - 1]}_${periode.tahun}`],
    judulFile: harian ? `Rekap LTT Harian - ${labelPeriode}` : `Rekap LTT - ${labelPeriode}`,
    lembar: [{
      nama: "Rekap LTT",
      judul: "LAPORAN REKAPITULASI LUAS TAMBAH TANAM (LTT)",
      info: [harian ? `Tanggal Laporan: ${labelPeriode}` : `Periode: ${labelPeriode}`],
      kolom,
      blok: [
        {
          t: "header",
          baris: [
            ["NO", "KECAMATAN", ...grup.flatMap((g) => [g, ""])],
            ["", "", ...grup.flatMap(() => ["Tanam (Ha)", "Panen (Ha)"])],
          ],
          gabung: [[1, 1, 2, 1], [1, 2, 2, 2], ...grup.map((_, i) => [1, 3 + i * 2, 1, 4 + i * 2] as [number, number, number, number])],
        },
        { t: "data", baris: rows.map((b, i) => [i + 1, b.kecamatan, ...nilai(b).map(sel)]) },
        { t: "total", nilai: ["JUMLAH", "", ...total], gabung: 2 },
        { t: "kosong" },
        { t: "catatan", teks: `• Data Padi bersumber dari sinkron e-Pusluh; sinkron terakhir: ${teksSinkron(sinkron)}.` },
        { t: "catatan", teks: `• File diunduh: ${formatTanggalJam(new Date())} WIB.` },
      ],
    }],
  };
}

// ─── LTT Padi format Provinsi (hari ini + 1 s.d hari ini) ─────────────────────
/** Warna persentase (sama dengan dashboard): <60 merah, 60–84 kuning, ≥85 hijau. */
const PERSEN_MERAH = { bg: "FFEF4444", fc: "FFFFFFFF" };
const PERSEN_KUNING = { bg: "FFFDE047", fc: "FF713F12" };
const PERSEN_HIJAU = { bg: "FF16A34A", fc: "FFFFFFFF" };
const WARNA_PERSEN = (p: number) => (p >= 85 ? PERSEN_HIJAU : p >= 60 ? PERSEN_KUNING : PERSEN_MERAH);

/** Bulan berjalan → realisasi hari ini + kumulatif 1 s.d hari ini. Bulan lalu → s.d tanggal terakhir bulan itu. */
export async function specLttProvinsi(s: Supa, { tahun, bulan }: { tahun: number; bulan: number }): Promise<SpesifikasiExcel> {
  const [d, sinkron] = await Promise.all([rekapProvinsiPadi(s, tahun, bulan), sinkronTerakhir()]);
  const tgl = Number(d.akhir.slice(8, 10));
  const bln = NAMA_BULAN[d.bulan - 1];
  const hariIniTeks = `${tgl} ${bln} ${d.tahun}`;
  const sd = `1 s.d ${hariIniTeks}`;
  const nK = KOLOM_PROV.length;

  // Warna = kelas Tailwind yang dipakai tabel di dashboard (components/tabel-ltt-provinsi.tsx).
  const W = {
    abu: { bg: "FFF9FAFB", fc: "FF4B5563" }, // gray-50 / gray-600 — No, Kecamatan, Target
    biruGrup: { bg: "FFDBEAFE", fc: "FF1E3A8A" }, // blue-100 / blue-900 — judul grup Realisasi
    biru: { bg: "FFEFF6FF", fc: "FF1E3A8A" }, // blue-50 — sub-kolom Realisasi
    ungu: { bg: "FFEDE9FE", fc: "FF4C1D95" }, // violet-100 — Total PM-AAS 1 s.d
    oranye: { bg: "FFFFEDD5", fc: "FF7C2D12" }, // orange-100 — Total LTT 1 s.d & Persentase (terkait)
    jumlah: { bg: "FFFEFCE8", fc: "FF854D0E" }, // yellow-50 / yellow-800 — baris JUMLAH
  };
  const ISI = { biru: "FFF7FAFF", ungu: "FFFAF8FF", oranye: "FFFFFBF5" }; // latar isi kolom (…-50 tipis)
  const NOL = "FFD1D5DB"; // gray-300 — angka 0 samar
  const TEKS = "FF1F2937"; // gray-800

  const kolom: Kolom[] = [
    { judul: "", lebar: 5, jenis: "bulat", rata: "center" },
    { judul: "", lebar: 22 },
    { judul: "", lebar: 16, jenis: "angka" },
    ...KOLOM_PROV.map(() => ({ judul: "", lebar: 13, jenis: "angka" as const })),
    { judul: "", lebar: 11, jenis: "angka" },
    { judul: "", lebar: 16, jenis: "angka" },
    { judul: "", lebar: 16, jenis: "angka" },
    { judul: "", lebar: 16, jenis: "angka" },
  ];
  const h = (v: string, w: { bg: string; fc: string }): Sel => ({ v: v.toUpperCase(), ...w });
  /** angka; 0 → abu-abu samar. `bg` = latar kolom, `tebal` = semibold di web. */
  const n = (x: number, bg?: string, tebal = false): Sel => (x ? { v: x, bg, fc: TEKS, tebal } : { v: 0, bg, fc: NOL });
  const persen = (p: number, ada: boolean): Sel =>
    ada ? { v: Math.round(p * 100) / 100, ...WARNA_PERSEN(p), tebal: true } : { v: "-", bg: W.abu.bg, fc: "FF9CA3AF" };
  const j = (x: number): Sel => (x ? { v: x, ...W.jumlah } : { v: 0, bg: W.jumlah.bg, fc: NOL });
  const cR = 4; // kolom pertama realisasi
  const cA = cR + nK + 1; // kolom setelah "Total LTT" harian

  return {
    namaFile: ["LTT_Padi_Provinsi", d.akhir],
    judulFile: `Realisasi LTT Padi 1 sd ${hariIniTeks}`,
    lembar: [{
      nama: "LTT Padi",
      judul: "LAPORAN LTT PADI (FORMAT PROVINSI)",
      info: [`Realisasi ${d.bulanBerjalan ? "hari ini" : "tanggal terakhir"} (${hariIniTeks}) dan kumulatif ${sd}`],
      kolom,
      beku: { x: 2, y: 7 },
      garis: "FFE5E7EB", // gray-200
      tanpaZebra: true,
      blok: [
        {
          t: "header",
          baris: [
            [
              h("No", W.abu), h("Kecamatan", W.abu), h(`Target LTT Bulan ${bln} ${d.tahun}`, W.abu),
              h(`Realisasi LTT ${hariIniTeks}`, W.biruGrup), ...Array.from({ length: nK }, () => h("", W.biruGrup)),
              h(`Total LTT PM-AAS ${sd}`, W.ungu), h(`Total LTT ${sd}`, W.oranye), h(`Persentase Total LTT ${sd}`, W.oranye),
            ],
            [
              h("", W.abu), h("", W.abu), h("", W.abu),
              ...KOLOM_PROV.map((k) => h(k.label, W.biru)), h("Total LTT", W.biru),
              h("", W.ungu), h("", W.oranye), h("", W.oranye),
            ],
          ],
          gabung: [
            [1, 1, 2, 1], [1, 2, 2, 2], [1, 3, 2, 3],
            [1, cR, 1, cR + nK],
            [1, cA, 2, cA], [1, cA + 1, 2, cA + 1], [1, cA + 2, 2, cA + 2],
          ],
        },
        {
          t: "total",
          gabung: 2,
          nilai: [
            { v: "JUMLAH", ...W.jumlah }, { v: "", ...W.jumlah }, j(d.total.target),
            ...KOLOM_PROV.map((k) => j(d.total.hariIni[k.kunci])), j(d.total.hariIni.total),
            j(d.total.kumulatifPmAas), j(d.total.kumulatif), persen(d.total.persen, d.total.target > 0),
          ],
        },
        {
          t: "data",
          baris: d.baris.map((b, i) => [
            { v: i + 1, fc: "FF6B7280" },
            { v: b.kecamatan, fc: "FF374151", tebal: true },
            b.target > 0 ? { v: b.target, fc: TEKS } : { v: "-", fc: "FF9CA3AF" },
            ...KOLOM_PROV.map((k) => n(b.hariIni[k.kunci])),
            n(b.hariIni.total, ISI.biru, true),
            n(b.kumulatifPmAas, ISI.ungu),
            n(b.kumulatif, ISI.oranye, true),
            persen(b.persen, b.target > 0),
          ]),
        },
        { t: "kosong" },
        { t: "catatan", teks: "Keterangan", fc: "FF374151" },
        { t: "catatan", teks: "< 60% — Rendah", ...PERSEN_MERAH },
        { t: "catatan", teks: "60% – 84,99% — Sedang", ...PERSEN_KUNING },
        { t: "catatan", teks: "≥ 85% — Baik / tercapai", ...PERSEN_HIJAU },
        { t: "catatan", teks: "-  Target belum diisi", bg: W.abu.bg, fc: "FF9CA3AF" },
        { t: "catatan", teks: `• Kolom Realisasi LTT ${hariIniTeks} hanya berisi laporan tanggal ${hariIniTeks}${d.bulanBerjalan ? " (hari ini)" : " (tanggal terakhir bulan ini)"}.` },
        { t: "catatan", teks: `• Total LTT PM-AAS dan Total LTT = akumulasi tanggal ${sd}.` },
        { t: "catatan", teks: `• Persentase = Total LTT ${sd} ÷ Target LTT bulan ${bln} × 100%.` },
        { t: "catatan", teks: "• Hanya jenis yang tampil di tabel yang dihitung; Oplah 2024/2025 (non PM-AAS), CSR, dan Rehab Bencana tidak dihitung." },
        { t: "catatan", teks: "• Angka 0 ditulis samar agar data yang berisi lebih mudah terlihat." },
        { t: "catatan", teks: `• Data Padi bersumber dari sinkron e-Pusluh; sinkron terakhir: ${teksSinkron(sinkron)}.` },
        { t: "catatan", teks: `• File diunduh: ${formatTanggalJam(new Date())} WIB.` },
      ],
    }],
  };
}

// ─── Realisasi LTT Padi per PPL (Admin Kab & Viewer) ──────────────────────────
/** kecamatanId null = semua kecamatan (ada baris JUMLAH KABUPATEN). Urutan sama dengan halaman. */
export async function specRealisasiPpl(s: Supa, f: { tahun: number; bulan: number; kecamatanId: number | null }): Promise<SpesifikasiExcel> {
  const d = await rekapRealisasiPpl(s, f);
  const kolom: Kolom[] = [
    { judul: "NO", lebar: 6, rata: "center" },
    { judul: "KECAMATAN / NAMA PPL / DESA", lebar: 34 },
    { judul: "STATUS TARGET", lebar: 28 },
    { judul: "TARGET PROVINSI (HA)", lebar: 14, jenis: "angka" },
    { judul: "TARGET ISIAN PPL (HA)", lebar: 14, jenis: "angka" },
    { judul: "SELISIH ISIAN PPL VS PROVINSI (HA)", lebar: 16, jenis: "angka" },
    { judul: "REALISASI TANAM (HA)", lebar: 16, jenis: "angka" },
    { judul: "CAPAIAN", lebar: 12, jenis: "persen2" },
  ];
  const cap = (p: number | null, tebal = true): Sel =>
    p == null ? { v: "–", bg: "FFF3F4F6", fc: "FF9CA3AF" } : { v: p / 100, ...WARNA_PERSEN(p), tebal };
  const status = (terisi: number, jumlah: number, target: number): Sel =>
    terisi === 0 ? { v: "Belum isi target", fc: "FFB91C1C", tebal: true }
    : Math.abs(target) < 0.005 ? { v: `Diisi 0 (${terisi}/${jumlah} desa)`, fc: "FF4B5563", tebal: true }
    : terisi < jumlah ? { v: `Target belum lengkap (${terisi}/${jumlah} desa)`, fc: "FFC2410C" }
    : `Lengkap (${terisi}/${jumlah} desa)`;
  const KEC = { bg: "FFF0FDF4", fc: "FF166534", tebal: true };
  const k$ = (v: string | number): Sel => ({ v, ...KEC });
  /** Angka 0 dibuat pudar (abu muda) supaya yang berisi lebih menonjol (baris PPL & desa saja, bukan baris total). */
  const PUDAR = "FF9CA3AF";
  const nol = (v: number | null): Sel => (v != null && Math.abs(v) < 0.005 ? { v: 0, fc: PUDAR } : v);
  /** Target provinsi & selisih isian (baris kabupaten/kecamatan). Selisih: merah kurang, hijau sama, biru lebih. */
  const prov = (tp: number | null, gaya: Partial<Exclude<Sel, string | number | null>> = {}): Sel =>
    tp == null ? { v: "Belum diisi", ...gaya, fc: "FF9CA3AF" } : { v: tp, ...gaya };
  const selisih = (isian: number, tp: number | null, gaya: Partial<Exclude<Sel, string | number | null>> = {}): Sel =>
    tp == null ? { v: "–", ...gaya, fc: "FF9CA3AF" } : { v: isian - tp, ...gaya, fc: warnaSelisih(isian - tp).fc, tebal: true };

  const blok: Blok[] = [headerKolom(kolom, "FF166534")];
  if (!f.kecamatanId) {
    blok.push({
      t: "total", gabung: 2,
      nilai: ["JUMLAH KABUPATEN", "", `${d.sudahIsi}/${d.jumlahPpl} PPL isi target`, prov(d.targetProv), d.target, selisih(d.target, d.targetProv), d.realisasi, cap(d.capaianProv)],
    });
  }
  d.kec.forEach((k, ki) => {
    const baris: Sel[][] = [[
      k$(ki + 1), k$(`KECAMATAN ${k.nama.toUpperCase()} (${k.ppl.length} PPL)`), k$(`${k.sudahIsi}/${k.ppl.length} PPL isi target`),
      prov(k.targetProv, KEC), k$(k.target), selisih(k.target, k.targetProv, KEC), k$(k.realisasi), cap(k.capaianProv),
    ]];
    k.ppl.forEach((p, pi) => {
      baris.push([
        `${ki + 1}.${pi + 1}`, { v: p.nama, tebal: true }, status(p.terisi, p.desa.length, p.target),
        "", nol(p.terisi ? p.target : null), "", nol(p.realisasi), cap(p.capaian),
      ]);
      for (const ds of p.desa) {
        baris.push([
          "", `      Desa ${ds.nama}`, ds.target == null ? { v: "Target kosong", fc: "FFB91C1C" } : Math.abs(ds.target) < 0.005 ? { v: "Diisi 0", fc: "FF4B5563" } : "",
          "", nol(ds.target), "", nol(ds.realisasi), cap(ds.capaian, false),
        ]);
      }
    });
    blok.push({ t: "data", baris });
  });
  blok.push(
    { t: "kosong" },
    { t: "catatan", teks: "Capaian: < 60% merah (rendah) · 60–84,99% kuning (sedang) · ≥ 85% hijau (baik) · – = belum isi target." },
    { t: "catatan", teks: "Kabupaten & kecamatan: capaian = realisasi ÷ Target Provinsi. PPL & desa: capaian = realisasi ÷ Target Isian PPL (jumlah target desa yang diisi PPL)." },
    { t: "catatan", teks: "Selisih isian PPL vs provinsi: merah = isian PPL kurang, hijau = sesuai, biru = lebih. Realisasi = luas tanam padi semua jenis LTT; realisasi desa yang belum ada target tetap dihitung." },
  );

  const namaKec = f.kecamatanId ? d.kec[0]?.nama : null;
  const sampai = `${Number(d.sampai.slice(8, 10))} ${NAMA_BULAN[d.bulan - 1]} ${d.tahun}`;
  return {
    namaFile: ["Realisasi_per_PPL", namaKec ?? "Kabupaten", `${NAMA_BULAN[d.bulan - 1]}_${d.tahun}`],
    judulFile: `Realisasi LTT Padi per PPL - ${namaKec ? `Kec. ${namaKec}` : "Kabupaten"} - ${NAMA_BULAN[d.bulan - 1]} ${d.tahun}`,
    lembar: [{
      nama: "Realisasi per PPL",
      judul: "REALISASI LUAS TAMBAH TANAM (LTT) PADI PER PPL",
      info: [`${namaKec ? `Kecamatan ${namaKec}` : "Kabupaten"} · Kumulatif 1 s.d. ${sampai} · Kecamatan: isian PPL kurang terbesar dulu, lalu capaian terendah · PPL urut dari pengisian target terendah, lalu capaian terendah`],
      kolom,
      beku: { y: 5 },
      tanpaZebra: true,
      blok,
    }],
  };
}

// ─── Rekapitulasi Desa per komoditas (dashboard Admin BPP) ────────────────────
/**
 * Sama dengan tabel "Rekapitulasi Desa" di dashboard BPP: satu komoditas, desa A–Z, baris JUMLAH.
 * Padi: Lahan Bera, Olah Lahan, Tanam, Panen. Jagung / Ubi Kayu: Tanam, Panen.
 * PEMANGGIL WAJIB mengisi kecamatanId dengan kecamatan milik Admin BPP.
 */
export async function specRekapDesa(s: Supa, f: { tahun: number; bulan: number; kom: Komoditas; kecamatanId: number }): Promise<SpesifikasiExcel> {
  const r = await ringkasanWilayah(s, f.tahun, f.bulan, f.kecamatanId);
  const namaKec = r.kecs.find((k) => k.id === f.kecamatanId)?.nama ?? "";
  const isPadi = f.kom === "Padi";
  const isi: { k: keyof RincianKom; judul: string }[] = [
    ...(isPadi ? [{ k: "bera" as const, judul: "LAHAN BERA (HA)" }, { k: "olah" as const, judul: "OLAH LAHAN (HA)" }] : []),
    { k: "tanam", judul: `TANAM ${f.kom.toUpperCase()} (HA)` },
    { k: "panen", judul: `PANEN ${f.kom.toUpperCase()} (HA)` },
  ];
  const kolom: Kolom[] = [
    { judul: "NO", lebar: 5, jenis: "bulat" },
    { judul: "NAMA DESA", lebar: 26 },
    ...isi.map((c): Kolom => ({ judul: c.judul, lebar: 15, jenis: "angka" })),
  ];
  const baris = [...r.baris].sort((a, b) => a.nama.localeCompare(b.nama, "id"));
  const jumlah = (k: keyof RincianKom) => Math.round(baris.reduce((a, b) => a + b.kom[f.kom][k], 0) * 100) / 100;
  const periode = `${NAMA_BULAN[f.bulan - 1]} ${f.tahun}`;
  return {
    namaFile: ["Rekap_Desa", f.kom, namaKec, `${NAMA_BULAN[f.bulan - 1]}_${f.tahun}`],
    judulFile: `Rekapitulasi Desa ${f.kom} - Kec. ${namaKec} - ${periode}`,
    lembar: [
      lembarTabel(
        "Rekapitulasi Desa",
        `REKAPITULASI DESA — ${f.kom.toUpperCase()} — KEC. ${namaKec.toUpperCase()}`,
        [`Realisasi ${f.kom.toLowerCase()} per desa · ${periode}`],
        kolom,
        baris.map((b, i) => [i + 1, b.nama, ...isi.map((c) => b.kom[f.kom][c.k])]),
        { nilai: ["JUMLAH", "", ...isi.map((c) => jumlah(c.k))], gabung: 2 },
        { beku: { y: 5 } },
      ),
    ],
  };
}

/**
 * Rekap LTT PM AAS (Padi) SATU HARI per kecamatan — padanan mode "Hari Ini" di /kab/pm-aas.
 * Target = target bulan dari tanggal itu (pembanding); Capaian tidak dihitung karena target bersifat bulanan.
 */
export async function specPmAasHarian(s: Supa, tanggal: string): Promise<SpesifikasiExcel> {
  const [y, m] = tanggal.split("-").map(Number);
  const kecs = await daftarKecamatan(s);
  const [lap, tgt] = await Promise.all([ambilLaporan(s, rentangTanggal(tanggal, tanggal), kecs), ambilTargetPmAasRinci(s, y, m)]);
  const pm = pmAasPerKec(lap);
  const nol = { tanam: 0, panen: 0 };
  const baris = kecs.filter((k) => (tgt.perKec.get(k.id) ?? 0) > 0 || (pm.perKec.get(k.id)?.tanam ?? 0) > 0 || (pm.perKec.get(k.id)?.panen ?? 0) > 0);
  const kolom: Kolom[] = [
    { judul: "No", lebar: 5, jenis: "bulat" },
    { judul: "Kecamatan", lebar: 24 },
    { judul: `Target ${NAMA_BULAN[m - 1]} (Ha)`, lebar: 16, jenis: "angka" },
    { judul: "Tanam (Ha)", lebar: 14, jenis: "angka" },
    { judul: "Panen (Ha)", lebar: 14, jenis: "angka" },
  ];
  return {
    namaFile: ["Rekap_PM_AAS_Harian", tanggal],
    lembar: [
      lembarTabel(
        "Rekap PM AAS",
        "REKAPITULASI LUAS TAMBAH TANAM (LTT) PM AAS (PADI) — HARIAN",
        [`Tanggal: ${tanggalPanjang(tanggal)}`],
        kolom,
        baris.map((k, i) => {
          const v = pm.perKec.get(k.id) ?? nol;
          return [i + 1, k.nama, tgt.perKec.get(k.id) ?? 0, v.tanam, v.panen];
        }),
        { nilai: ["JUMLAH", "", tgt.total, pm.total.tanam, pm.total.panen], gabung: 2 },
      ),
    ],
  };
}
