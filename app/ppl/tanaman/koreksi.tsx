"use client";

import { useState, useTransition } from "react";
import { Loader2, PencilLine, Undo2 } from "lucide-react";
import { ALASAN_KOREKSI, type AlasanKoreksi } from "./hitung";
import { batalKoreksiAction, simpanKoreksiAction } from "./actions";

type BarisTanam = { tanggalTanam: string; label: string; sisa: number };

/** Angka luas dari ketikan (koma atau titik desimal). Kosong / tidak valid → 0. */
function angka(teks: string): number {
  const n = Number(teks.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

/**
 * Tombol "Koreksi" + isian di dalam kartu 🔴 lewat waktu: luas per tanggal tanam + alasan (pilihan).
 * Hanya memengaruhi Pantau Tanaman; laporan LTT tidak disentuh.
 */
export function FormKoreksi({
  desaId,
  komoditas,
  jenisLtt,
  metode,
  baris,
}: {
  desaId: number;
  komoditas: string;
  jenisLtt: string;
  metode: string;
  baris: BarisTanam[];
}) {
  const [buka, setBuka] = useState(false);
  const [isi, setIsi] = useState<Record<string, string>>({});
  const [alasan, setAlasan] = useState<AlasanKoreksi | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [proses, mulai] = useTransition();

  if (!buka) {
    return (
      <button
        type="button"
        onClick={() => {
          setGalat(null);
          setBuka(true);
        }}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-orange-500 px-3.5 text-xs font-bold text-white shadow-sm transition hover:bg-orange-600 active:scale-95"
      >
        <PencilLine size={14} /> Koreksi
      </button>
    );
  }

  const simpan = () => {
    setGalat(null);
    const data = baris.map((b) => ({ tanggalTanam: b.tanggalTanam, luas: angka(isi[b.tanggalTanam] ?? "") })).filter((x) => x.luas > 0);
    if (data.length === 0) return setGalat("Isi luas koreksi minimal pada satu tanggal tanam.");
    const lebih = baris.find((b) => angka(isi[b.tanggalTanam] ?? "") > b.sisa + 0.005);
    if (lebih) return setGalat(`Luas koreksi tanam ${lebih.label} melebihi sisa (${fmt(lebih.sisa)} ha).`);
    if (!alasan) return setGalat("Pilih alasan koreksi.");
    mulai(async () => {
      const r = await simpanKoreksiAction({ desaId, komoditas, jenisLtt, metode, alasan, isi: data }).catch(() => ({
        sukses: false,
        pesan: "Gagal menyimpan koreksi. Coba lagi.",
      }));
      if (!r.sukses) setGalat(r.pesan);
      else {
        setBuka(false);
        setIsi({});
        setAlasan(null);
      }
    });
  };

  return (
    <div className="w-full rounded-xl border border-amber-200 bg-amber-50 p-3">
      <p className="text-sm font-bold text-amber-900">Koreksi kartu</p>
      <p className="mt-0.5 text-[11px] leading-snug text-amber-800">
        Koreksi ini hanya menghilangkan peringatan di kartu, <b>tidak mengubah data laporan LTT</b> Anda. Isi luas tanaman yang
        sudah tidak ada di lapangan.
      </p>

      <div className="mt-2.5 space-y-1.5">
        {baris.map((b) => (
          <label key={b.tanggalTanam} className="flex items-center justify-between gap-2 text-xs text-gray-700">
            <span>
              Tanam {b.label} <span className="text-gray-500">(sisa {fmt(b.sisa)} ha)</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <input
                type="text"
                inputMode="decimal"
                value={isi[b.tanggalTanam] ?? ""}
                onChange={(e) => setIsi((v) => ({ ...v, [b.tanggalTanam]: e.target.value }))}
                placeholder="0"
                disabled={proses}
                className="h-8 w-20 rounded-lg border border-gray-300 bg-white px-2 text-right text-xs font-semibold"
              />
              ha
            </span>
          </label>
        ))}
      </div>

      <fieldset className="mt-3">
        <legend className="text-[11px] font-bold text-amber-900">Alasan</legend>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {(Object.keys(ALASAN_KOREKSI) as AlasanKoreksi[]).map((a) => (
            <label
              key={a}
              className={`relative cursor-pointer rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                alasan === a ? "border-amber-600 bg-amber-600 text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              <input type="radio" name={`alasan-${desaId}-${jenisLtt}-${metode}`} value={a} checked={alasan === a} onChange={() => setAlasan(a)} disabled={proses} className="sr-only" />
              {ALASAN_KOREKSI[a]}
            </label>
          ))}
        </div>
      </fieldset>

      {galat && <p className="mt-2 text-[11px] font-semibold text-red-600">{galat}</p>}

      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={proses}
          onClick={() => setBuka(false)}
          className="h-8 rounded-lg border border-gray-300 bg-white px-3 text-xs font-bold text-gray-700 transition hover:bg-gray-50 active:scale-95 disabled:opacity-50"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={proses}
          onClick={() => setIsi(Object.fromEntries(baris.map((b) => [b.tanggalTanam, fmt(b.sisa)])))}
          className="h-8 rounded-lg border border-amber-300 bg-white px-3 text-xs font-bold text-amber-800 transition hover:bg-amber-100 active:scale-95 disabled:opacity-50"
        >
          Tutup semua
        </button>
        <button
          type="button"
          disabled={proses}
          onClick={simpan}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-bold text-white transition hover:bg-amber-700 active:scale-95 disabled:opacity-60"
        >
          {proses && <Loader2 size={12} className="animate-spin" />} Simpan
        </button>
      </div>
    </div>
  );
}

/** Tombol "Batal" di Riwayat Koreksi, dengan konfirmasi di tempat (bukan pop-up browser). */
export function TombolBatalKoreksi({ id }: { id: number }) {
  const [tanya, setTanya] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [proses, mulai] = useTransition();

  if (!tanya) {
    return (
      <button
        type="button"
        onClick={() => {
          setGalat(null);
          setTanya(true);
        }}
        className="inline-flex h-7 items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 text-[11px] font-bold text-gray-600 transition hover:bg-gray-50 active:scale-95"
      >
        <Undo2 size={12} /> Batal
      </button>
    );
  }

  return (
    <span className="flex flex-wrap items-center justify-end gap-1.5">
      {galat && <span className="text-[11px] font-semibold text-red-600">{galat}</span>}
      <span className="text-[11px] text-gray-600">Batalkan koreksi?</span>
      <button
        type="button"
        disabled={proses}
        onClick={() => setTanya(false)}
        className="h-7 rounded-lg border border-gray-300 bg-white px-2.5 text-[11px] font-bold text-gray-600 transition hover:bg-gray-50 disabled:opacity-50"
      >
        Tidak
      </button>
      <button
        type="button"
        disabled={proses}
        onClick={() =>
          mulai(async () => {
            const r = await batalKoreksiAction(id).catch(() => ({ sukses: false, pesan: "Gagal membatalkan. Coba lagi." }));
            if (!r.sukses) setGalat(r.pesan);
          })
        }
        className="inline-flex h-7 items-center gap-1 rounded-lg bg-red-600 px-2.5 text-[11px] font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
      >
        {proses && <Loader2 size={11} className="animate-spin" />} Ya, batalkan
      </button>
    </span>
  );
}
