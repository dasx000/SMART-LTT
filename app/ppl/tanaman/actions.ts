"use server";

import { revalidatePath } from "next/cache";
import { wajibRole } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseSiap } from "@/lib/env";
import { desaBinaanSaya } from "@/lib/data";
import { ALASAN_KOREKSI, kunciTanam, type AlasanKoreksi } from "./hitung";
import { muatPantau } from "./data";

export type ResponsKoreksi = { sukses: boolean; pesan: string };

export type IsianKoreksi = {
  desaId: number;
  komoditas: string;
  jenisLtt: string;
  metode: string;
  alasan: AlasanKoreksi;
  /** Luas per tanggal tanam (hanya yang diisi > 0). */
  isi: { tanggalTanam: string; luas: number }[];
};

const EPS = 0.005;
const bulat = (n: number) => Math.round(n * 100) / 100;

function segarkan() {
  revalidatePath("/ppl/tanaman");
  revalidatePath("/bpp/tanaman");
}

/**
 * Simpan koreksi kartu 🔴 lewat waktu ke ltt.pantau_koreksi (per tanggal tanam).
 * Hanya memengaruhi Pantau Tanaman — laporan_ltt tidak disentuh. Sisa & status dihitung ulang
 * di server (bukan dari browser): luas tidak boleh melebihi sisa, dan tanggal harus berstatus lewat waktu.
 */
export async function simpanKoreksiAction(k: IsianKoreksi): Promise<ResponsKoreksi> {
  const p = await wajibRole("penyuluh", "admin_bpp");
  if (!supabaseSiap()) return { sukses: false, pesan: "Koneksi Supabase belum aktif." };
  if (!k || !Number.isInteger(k.desaId) || typeof k.jenisLtt !== "string" || typeof k.metode !== "string" || !Array.isArray(k.isi)) {
    return { sukses: false, pesan: "Permintaan tidak valid." };
  }
  if (!(k.alasan in ALASAN_KOREKSI)) return { sukses: false, pesan: "Pilih alasan koreksi." };

  const isi = k.isi
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x?.tanggalTanam)) && Number.isFinite(Number(x?.luas)))
    .map((x) => ({ tanggalTanam: x.tanggalTanam, luas: bulat(Number(x.luas)) }))
    .filter((x) => x.luas > 0);
  if (isi.length === 0) return { sukses: false, pesan: "Isi luas koreksi minimal pada satu tanggal tanam." };
  if (new Set(isi.map((x) => x.tanggalTanam)).size !== isi.length) return { sukses: false, pesan: "Permintaan tidak valid." };

  const s = await supabaseServer();
  const desa = await desaBinaanSaya(s, p.id);
  if (!desa.some((d) => d.id === k.desaId)) return { sukses: false, pesan: "Desa ini bukan desa binaan Anda." };

  const petak = new Map((await muatPantau(s, [k.desaId])).map((x) => [kunciTanam(x), x]));
  for (const x of isi) {
    const t = petak.get(kunciTanam({ desaId: k.desaId, komoditas: k.komoditas, jenisLtt: k.jenisLtt, metode: k.metode, tanggalTanam: x.tanggalTanam }));
    if (!t || t.status !== "lewat") {
      segarkan();
      return { sukses: false, pesan: "Data kartu sudah berubah. Muat ulang halaman lalu coba lagi." };
    }
    if (x.luas > t.sisa + EPS) {
      return { sukses: false, pesan: `Luas koreksi tanam ${x.tanggalTanam} melebihi sisa (${t.sisa} ha).` };
    }
  }

  const { error } = await s.from("pantau_koreksi").insert(
    isi.map((x) => ({
      desa_id: k.desaId,
      komoditas: k.komoditas,
      jenis_ltt: k.jenisLtt,
      metode: k.metode,
      tanggal_tanam: x.tanggalTanam,
      luas: x.luas,
      alasan: k.alasan,
      dibuat_oleh: p.id,
    })),
  );
  if (error) {
    console.error("[pantau-tanaman] simpan koreksi:", error.message);
    return { sukses: false, pesan: "Gagal menyimpan koreksi. Coba lagi." };
  }

  segarkan();
  return { sukses: true, pesan: "Koreksi disimpan." };
}

/** Batalkan satu koreksi (hapus barisnya) — hanya PPL desa binaan. Kartu muncul lagi bila masih ada sisa. */
export async function batalKoreksiAction(id: number): Promise<ResponsKoreksi> {
  const p = await wajibRole("penyuluh", "admin_bpp");
  if (!supabaseSiap()) return { sukses: false, pesan: "Koneksi Supabase belum aktif." };
  if (!Number.isInteger(id)) return { sukses: false, pesan: "Permintaan tidak valid." };

  const s = await supabaseServer();
  const { data: baris } = await s.from("pantau_koreksi").select("id, desa_id").eq("id", id).maybeSingle();
  if (!baris) {
    segarkan();
    return { sukses: true, pesan: "Koreksi sudah tidak ada." };
  }
  const desa = await desaBinaanSaya(s, p.id);
  if (!desa.some((d) => d.id === baris.desa_id)) return { sukses: false, pesan: "Desa ini bukan desa binaan Anda." };

  const { error } = await s.from("pantau_koreksi").delete().eq("id", id);
  if (error) {
    console.error("[pantau-tanaman] batal koreksi:", error.message);
    return { sukses: false, pesan: "Gagal membatalkan. Coba lagi." };
  }

  segarkan();
  return { sukses: true, pesan: "Koreksi dibatalkan." };
}
