import "server-only";
import type { supabaseServer } from "@/lib/supabase/server";
import { ambilSemua } from "@/lib/supabase/ambil-semua";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { tanggalIsoWIB } from "@/lib/format";
import {
  ALASAN_KOREKSI,
  BATAS_TAMPIL_HARI,
  hitungPantau,
  jenisTanam,
  metodeKelompok,
  type AlasanKoreksi,
  type BarisLaporan,
  type KomoditasPantau,
  type KoreksiTanam,
  type Petak,
} from "./hitung";

type Supa = Awaited<ReturnType<typeof supabaseServer>>;

/** Satu baris riwayat koreksi (untuk daftar Riwayat Koreksi & tombol Batal). */
export type RiwayatKoreksi = KoreksiTanam & { id: number; dibuatOleh: string | null; namaPembuat: string; dibuatPada: string };

/**
 * Koreksi PPL untuk desa-desa ini yang masih relevan (tanggal tanam ≤ BATAS_TAMPIL_HARI hari lalu),
 * terbaru dulu. Tabel belum ada (migrasi 0023 belum dijalankan) / gagal dibaca → kosong.
 */
export async function muatKoreksi(s: Supa, desaIds: number[]): Promise<RiwayatKoreksi[]> {
  if (desaIds.length === 0) return [];
  const batas = new Date(Date.parse(`${tanggalIsoWIB()}T00:00:00Z`) - (BATAS_TAMPIL_HARI + 1) * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await s
    .from("pantau_koreksi")
    .select("id, desa_id, komoditas, jenis_ltt, metode, tanggal_tanam, luas, alasan, dibuat_oleh, created_at")
    .in("desa_id", desaIds)
    .gte("tanggal_tanam", batas)
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error || !data) {
    if (error) console.error("[pantau-tanaman] baca koreksi:", error.message);
    return [];
  }

  // Nama pembuat dari core.profiles (dibaca dengan service role, hanya nama)
  const ids = [...new Set(data.map((r) => r.dibuat_oleh).filter((x): x is string => Boolean(x)))];
  const nama = new Map<string, string>();
  if (ids.length) {
    const { data: prof } = await supabaseAdmin().schema("core").from("profiles").select("id, nama").in("id", ids);
    for (const p of prof ?? []) nama.set(p.id, p.nama ?? "-");
  }

  return data
    .filter((r) => r.alasan in ALASAN_KOREKSI)
    .map((r) => ({
      id: r.id,
      desaId: r.desa_id,
      komoditas: r.komoditas,
      jenisLtt: r.jenis_ltt,
      metode: r.metode,
      tanggalTanam: String(r.tanggal_tanam).slice(0, 10),
      luas: Number(r.luas) || 0,
      alasan: r.alasan as AlasanKoreksi,
      dibuatOleh: r.dibuat_oleh,
      namaPembuat: r.dibuat_oleh ? (nama.get(r.dibuat_oleh) ?? "-") : "-",
      dibuatPada: r.created_at,
    }));
}

/**
 * Semua kartu Pantau Tanaman untuk desa-desa ini (dihitung dari laporan_ltt, baca saja), sudah dikurangi
 * koreksi PPL. Padi: hanya jenis LTT aktif. `koreksi` boleh diberikan bila sudah dimuat (hindari baca dua kali).
 */
export async function muatPantau(s: Supa, desaIds: number[], koreksi?: KoreksiTanam[]): Promise<Petak[]> {
  if (desaIds.length === 0) return [];
  const kor = koreksi ?? (await muatKoreksi(s, desaIds));
  const data = await ambilSemua<{
    desa_id: number;
    komoditas: string;
    tanggal_lapor: string;
    realisasi_tanam: number;
    realisasi_panen: number;
    metode_penanaman: string | null;
    jenis: unknown; // relasi jenis_ltt: { nama, aktif } (PostgREST bisa juga mengetik sebagai array)
  }>((dari, sampai) =>
    s
      .from("laporan_ltt")
      .select("desa_id, komoditas, tanggal_lapor, realisasi_tanam, realisasi_panen, metode_penanaman, jenis:jenis_ltt_id(nama, aktif)")
      .in("desa_id", desaIds)
      .in("komoditas", ["Padi", "Jagung"])
      .is("dihapus_pada", null)
      .or("realisasi_tanam.gt.0,realisasi_panen.gt.0")
      .order("id")
      .range(dari, sampai),
  );

  const baris: BarisLaporan[] = data.flatMap((r) => {
    const rel = (Array.isArray(r.jenis) ? r.jenis[0] : r.jenis) as { nama?: string; aktif?: boolean } | null | undefined;
    // Padi: hanya jenis LTT yang aktif di master (yang nonaktif, mis. Oplah 2024 / CSR 2025, tidak ditampilkan)
    if (r.komoditas === "Padi" && rel?.aktif === false) return [];
    const jenis = jenisTanam(r.komoditas, r.metode_penanaman, rel?.nama ?? null);
    if (!jenis) return [];
    return [
      {
        desa_id: r.desa_id,
        komoditas: r.komoditas as KomoditasPantau,
        jenis,
        jenisLtt: rel?.nama ?? "-",
        metode: metodeKelompok(r.komoditas, r.metode_penanaman),
        tanggal: tanggalIsoWIB(r.tanggal_lapor),
        tanam: Number(r.realisasi_tanam) || 0,
        panen: Number(r.realisasi_panen) || 0,
      },
    ];
  });

  return hitungPantau(baris, tanggalIsoWIB(), kor);
}
