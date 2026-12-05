import type { Metadata } from "next";
import { wajibRole } from "@/lib/auth";
import { KerangkaHalaman } from "@/components/kerangka-halaman";
import { supabaseServer } from "@/lib/supabase/server";
import { daftarDesa } from "@/lib/data";
import { daftarAnggota } from "@/lib/pengguna";
import { FormFilter, JudulHalaman, Kosong, Pilihan } from "@/components/ui";
import { DaftarPantau, KeteranganPantau, RingkasPantau, RiwayatKoreksiPantau } from "@/components/pantau-tanaman";
import { teksParam, type CariParam } from "@/lib/param";
import type { KomoditasPantau } from "@/app/ppl/tanaman/hitung";
import { muatKoreksi, muatPantau } from "@/app/ppl/tanaman/data";

export const metadata: Metadata = { title: "Pantau Tanaman BPP — SMART LTT" };

const KOM: { v: string; t: string; kom: KomoditasPantau | null }[] = [
  { v: "", t: "Semua", kom: null },
  { v: "padi", t: "Padi", kom: "Padi" },
  { v: "jagung", t: "Jagung", kom: "Jagung" },
];

/**
 * /bpp/tanaman[?komoditas=padi|jagung][&ppl=<user_id>] — Pantau Tanaman untuk seluruh desa di kecamatan,
 * dengan nama PPL pembina di tiap kartu. Perhitungan sama persis dengan /ppl/tanaman. Baca saja.
 */
export default function HalamanPantauTanamanBpp({ searchParams }: { searchParams: CariParam }) {
  return (
    <KerangkaHalaman judul="BPP" role={["admin_bpp"]} gaya="bpp">
      <Isi searchParams={searchParams} />
    </KerangkaHalaman>
  );
}

async function Isi({ searchParams }: { searchParams: CariParam }) {
  const p = await wajibRole("admin_bpp");
  if (!p.kecamatanId) return <Kosong teks="Akun Anda belum terikat ke kecamatan. Hubungi Admin Kabupaten." />;
  const q = await searchParams;
  const filterKom = KOM.find((k) => k.v === (teksParam(q, "komoditas") ?? "")) ?? KOM[0];

  const s = await supabaseServer();
  const [desa, anggota] = await Promise.all([
    daftarDesa(s, p.kecamatanId),
    daftarAnggota({ kecamatanId: p.kecamatanId, role: ["penyuluh", "admin_bpp"] }),
  ]);
  const ppl = anggota.filter((u) => u.aktif && u.desaIds.length > 0);
  const pilihPpl = ppl.find((u) => u.id === teksParam(q, "ppl")) ?? null;

  const namaDesa = new Map(desa.map((d) => [d.id, d.nama]));
  // Satu desa bisa dibina lebih dari satu PPL → nama digabung
  const pplDesa = new Map<number, string>();
  for (const d of desa) {
    const nama = ppl.filter((u) => u.desaIds.includes(d.id)).map((u) => u.nama);
    if (nama.length) pplDesa.set(d.id, nama.join(", "));
  }

  const desaIds = pilihPpl ? desa.filter((d) => pilihPpl.desaIds.includes(d.id)).map((d) => d.id) : desa.map((d) => d.id);
  const koreksi = await muatKoreksi(s, desaIds);
  const semua = await muatPantau(s, desaIds, koreksi);
  const petak = filterKom.kom ? semua.filter((x) => x.komoditas === filterKom.kom) : semua;
  const riwayat = filterKom.kom ? koreksi.filter((x) => x.komoditas === filterKom.kom) : koreksi;

  return (
    <>
      <JudulHalaman
        judul="Pantau Tanaman"
        sub="Perkiraan panen dari laporan tanam seluruh desa di kecamatan — untuk mengingatkan PPL yang belum lapor panen."
      />
      <FormFilter dasar="/bpp/tanaman">
        <Pilihan label="Komoditas" name="komoditas" nilai={filterKom.v} opsi={KOM.map(({ v, t }) => ({ v, t }))} />
        <Pilihan label="PPL" name="ppl" nilai={pilihPpl?.id ?? ""} opsi={[{ v: "", t: "Semua PPL" }, ...ppl.map((u) => ({ v: u.id, t: u.nama }))]} />
      </FormFilter>
      <RingkasPantau petak={petak} />
      <DaftarPantau petak={petak} namaDesa={namaDesa} pplDesa={pplDesa} bisaLapor={false} />
      <RiwayatKoreksiPantau riwayat={riwayat} namaDesa={namaDesa} bisaBatal={false} />
      <KeteranganPantau untuk="bpp" />
    </>
  );
}
