import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { NAMA_BULAN_PENDEK, tanggalIsoWIB } from "@/lib/format";

/**
 * Waktu sinkron e-Pusluh terakhir yang sukses (ISO), atau null.
 * logs_sinkron hanya bisa dibaca Admin Kab (RLS) → dibaca di server lewat admin, hanya waktunya.
 * Dipakai di Lapor Padi PPL, dashboard Kab (semua role Kab termasuk Viewer), dan dashboard BPP.
 */
export async function sinkronTerakhir(): Promise<string | null> {
  try {
    const { data } = await supabaseAdmin()
      .from("logs_sinkron")
      .select("waktu")
      .like("status", "Sukses%")
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data?.waktu as string | undefined) ?? null;
  } catch {
    return null;
  }
}

const jamWIB = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });

/**
 * Teks waktu sinkron: "1 Des 2026, 08.15 WIB" (atau "Hari ini, 08.15 WIB" bila `relatif`).
 * null → "belum ada data sinkron". Untuk Excel pakai relatif=false (file dibuka hari lain).
 */
export function teksSinkron(waktu: string | null, relatif = false): string {
  if (!waktu) return "belum ada data sinkron";
  const jam = jamWIB.format(new Date(waktu));
  const tgl = tanggalIsoWIB(waktu);
  if (relatif && tgl === tanggalIsoWIB()) return `Hari ini, ${jam} WIB`;
  const [y, m, d] = tgl.split("-").map(Number);
  return `${d} ${NAMA_BULAN_PENDEK[m - 1]} ${y}, ${jam} WIB`;
}
