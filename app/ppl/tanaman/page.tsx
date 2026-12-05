import type { Metadata } from "next";
import Link from "next/link";
import { LeafyGreen, Wheat } from "lucide-react";
import { wajibRole } from "@/lib/auth";
import { KerangkaHalaman } from "@/components/kerangka-halaman";
import { supabaseServer } from "@/lib/supabase/server";
import { desaBinaanSaya } from "@/lib/data";
import { teksParam, type CariParam } from "@/lib/param";
import { DaftarPantau, KeteranganPantau, KosongPantau, RingkasPantau, RiwayatKoreksiPantau } from "@/components/pantau-tanaman";
import type { KomoditasPantau } from "./hitung";
import { muatKoreksi, muatPantau } from "./data";

export const metadata: Metadata = { title: "Pantau Tanaman — SMART LTT" };

const FILTER: { slug: string; label: string; kom: KomoditasPantau | null }[] = [
  { slug: "", label: "Semua", kom: null },
  { slug: "padi", label: "Padi", kom: "Padi" },
  { slug: "jagung", label: "Jagung", kom: "Jagung" },
];

/**
 * /ppl/tanaman[?komoditas=padi|jagung] — perkiraan panen dari laporan tanam di desa binaan,
 * untuk mengingatkan yang sudah lewat waktu tapi panennya belum dilaporkan. Server Component, baca saja.
 * Versi BPP (seluruh kecamatan): /bpp/tanaman.
 */
export default function HalamanPantauTanaman({ searchParams }: { searchParams: CariParam }) {
  return (
    <KerangkaHalaman
      judul="Pantau Tanaman"
      role={["penyuluh", "admin_bpp"]}
      panel={{
        judul: "Pantau Tanaman",
        sub: "Perkiraan panen dari laporan tanam. Ini hanya pengingat, jika tidak sesuai abaikan saja.",
      }}
    >
      <Isi searchParams={searchParams} />
    </KerangkaHalaman>
  );
}

async function Isi({ searchParams }: { searchParams: CariParam }) {
  const p = await wajibRole("penyuluh", "admin_bpp");
  const q = await searchParams;
  const filter = FILTER.find((f) => f.slug === (teksParam(q, "komoditas") ?? "")) ?? FILTER[0];

  const s = await supabaseServer();
  const desa = await desaBinaanSaya(s, p.id);
  const namaDesa = new Map(desa.map((d) => [d.id, d.nama]));

  if (desa.length === 0) {
    return <KosongPantau>Belum ada desa binaan. Hubungi admin BPP untuk mengatur WKPP Anda.</KosongPantau>;
  }

  const desaIds = desa.map((d) => d.id);
  const koreksi = await muatKoreksi(s, desaIds);
  const semua = await muatPantau(s, desaIds, koreksi);
  const petak = filter.kom ? semua.filter((x) => x.komoditas === filter.kom) : semua;
  const riwayat = filter.kom ? koreksi.filter((x) => x.komoditas === filter.kom) : koreksi;

  return (
    <>
      <RingkasPantau petak={petak} />

      <div className="mt-4 flex gap-2">
        {FILTER.map((f) => {
          const aktif = f.slug === filter.slug;
          return (
            <Link
              key={f.slug}
              href={f.slug ? `/ppl/tanaman?komoditas=${f.slug}` : "/ppl/tanaman"}
              replace
              scroll={false}
              className={`flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition active:scale-95 ${
                aktif ? "bg-green-600 text-white shadow-sm" : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {f.kom === "Padi" && <Wheat size={14} />}
              {f.kom === "Jagung" && <LeafyGreen size={14} />}
              {f.label}
            </Link>
          );
        })}
      </div>

      <DaftarPantau petak={petak} namaDesa={namaDesa} bisaLapor />
      <RiwayatKoreksiPantau riwayat={riwayat} namaDesa={namaDesa} bisaBatal />
      <KeteranganPantau untuk="ppl" />
    </>
  );
}
