import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, History, Hourglass, Info, LeafyGreen, NotebookPen, Wheat } from "lucide-react";
import { NAMA_BULAN_PENDEK, formatAngka } from "@/lib/format";
import {
  ALASAN_KOREKSI,
  BATAS_TAMPIL_HARI,
  LABEL_JENIS,
  UMUR_PANEN,
  type JenisTanam,
  type Petak,
  type StatusPantau,
} from "@/app/ppl/tanaman/hitung";
import type { RiwayatKoreksi } from "@/app/ppl/tanaman/data";
import { FormKoreksi, TombolBatalKoreksi } from "@/app/ppl/tanaman/koreksi";

/**
 * Tampilan Pantau Tanaman yang dipakai bersama halaman PPL (/ppl/tanaman) dan BPP (/bpp/tanaman).
 * Server Component, tanpa JS di browser (buka-tutup kartu memakai <details>).
 */


export function RingkasPantau({ petak }: { petak: Petak[] }) {
  const per = (st: StatusPantau) => petak.filter((x) => x.status === st);
  return (
    <div className="grid grid-cols-3 gap-2">
      <Ringkas label="Lewat waktu" isi={per("lewat")} warna="border-red-200 bg-red-50 text-red-700" ikon="🔴" />
      <Ringkas label="Masa panen" isi={per("masa")} warna="border-green-200 bg-green-50 text-green-700" ikon="🟢" />
      <Ringkas label="Belum masa" isi={per("belum")} warna="border-gray-200 bg-gray-50 text-gray-600" ikon="⏳" />
    </div>
  );
}

/**
 * Daftar kartu per status. `pplDesa` (BPP): nama PPL pembina tiap desa, ditampilkan di kartu.
 * `bisaLapor` (PPL): tombol Lapor Panen (Jagung) dan tombol Koreksi di kartu 🔴 lewat waktu.
 */
export function DaftarPantau({
  petak,
  namaDesa,
  pplDesa,
  bisaLapor,
}: {
  petak: Petak[];
  namaDesa: Map<number, string>;
  pplDesa?: Map<number, string>;
  bisaLapor: boolean;
}) {
  if (petak.length === 0) {
    return <KosongPantau>Tidak ada tanaman yang menunggu laporan panen. Semua laporan tanam sudah dipasangkan dengan laporan panen.</KosongPantau>;
  }
  const per = (st: StatusPantau) => petak.filter((x) => x.status === st);
  const lewat = per("lewat");
  const masa = per("masa");
  const belum = per("belum");
  const kartu = (list: Petak[]) =>
    gabung(list).map((g) => (
      <Kartu key={g.kunci} g={g} desa={namaDesa.get(g.desaId) ?? "-"} ppl={pplDesa ? (pplDesa.get(g.desaId) ?? "Belum ada PPL") : undefined} bisaLapor={bisaLapor} />
    ));

  return (
    <div className="mt-6 space-y-6">
      {lewat.length > 0 && (
        <Kelompok judul="🔴 Lewat waktu — belum lapor panen" warna="text-red-700">
          {kartu(lewat)}
        </Kelompok>
      )}
      {masa.length > 0 && (
        <Kelompok judul="🟢 Sedang masa panen" warna="text-green-700">
          {kartu(masa)}
        </Kelompok>
      )}
      {belum.length > 0 && (
        <Kelompok judul="⏳ Belum masa panen" warna="text-gray-600">
          {kartu(belum)}
        </Kelompok>
      )}
    </div>
  );
}

export function KeteranganPantau({ untuk }: { untuk: "ppl" | "bpp" }) {
  return (
    <div className="mt-8 flex gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-[11px] leading-relaxed text-gray-500">
      <Info size={14} className="mt-0.5 shrink-0" />
      <div>
        <p className="font-semibold text-gray-600">Masa panen ideal · status &quot;lewat waktu&quot; setelah:</p>
        <ul className="mt-0.5">
          {(Object.keys(UMUR_PANEN) as JenisTanam[]).map((j) => {
            const u = UMUR_PANEN[j];
            return (
              <li key={j}>
                {LABEL_JENIS[j]}
                {j === "Reguler" && " (tanam pindah)"}
                {j === "PM AAS" && " (tabela)"}: {u.mulai}–{u.akhirIdeal} {u.satuan} · lewat &gt; {u.lewat} {u.satuan}
              </li>
            );
          })}
        </ul>
        <p className="mt-1">
          Dihitung dari tanggal laporan tanam; laporan panen dipasangkan ke laporan tanam paling lama di desa yang sama dengan jenis
          LTT dan metode yang sama. Kartu hilang setelah panennya dilaporkan (Padi: setelah data e-Pusluh tersinkron), atau
          otomatis setelah lebih dari {BATAS_TAMPIL_HARI} hari sejak tanam.{" "}
          <b className="font-semibold text-gray-600">Fitur ini belum mengenali tanaman puso/rusak.</b>{" "}
          {untuk === "ppl"
            ? "Jika tanaman puso/rusak, atau panennya sudah dilaporkan tetapi kartu masih lewat waktu, gunakan tombol Koreksi di kartu. Koreksi hanya menghilangkan peringatan, tidak mengubah data laporan LTT, dan bisa dibatalkan di Riwayat Koreksi."
            : "PPL dapat mengoreksi kartu lewat waktu (mis. tanaman puso/rusak); koreksinya tampil di Riwayat Koreksi. Koreksi hanya menghilangkan peringatan, tidak mengubah data laporan LTT."}
        </p>
      </div>
    </div>
  );
}

/**
 * Riwayat koreksi PPL (tanggal tanam yang masih relevan), terbaru dulu. Dibuka-tutup.
 * PPL (`bisaBatal`): ada tombol Batal. BPP: hanya melihat, dengan nama PPL pembuat.
 */
export function RiwayatKoreksiPantau({
  riwayat,
  namaDesa,
  bisaBatal,
}: {
  riwayat: RiwayatKoreksi[];
  namaDesa: Map<number, string>;
  bisaBatal: boolean;
}) {
  if (riwayat.length === 0) return null;
  const total = riwayat.reduce((a, r) => a + r.luas, 0);
  return (
    <details className="group mt-6 rounded-2xl border border-gray-200 bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-3.5 [&::-webkit-details-marker]:hidden">
        <History size={16} className="shrink-0 text-gray-500" />
        <span className="flex-1 text-sm font-bold text-gray-700">
          Riwayat Koreksi <span className="font-normal text-gray-500">({riwayat.length} · {formatAngka(total)} ha)</span>
        </span>
        <ChevronDown size={18} className="shrink-0 text-gray-400 transition-transform group-open:rotate-180" />
      </summary>
      <ul className="divide-y divide-gray-100 border-t border-gray-100">
        {riwayat.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 px-3.5 py-2.5 text-xs">
            <div className="min-w-0">
              <p className="font-semibold text-gray-800">
                {r.komoditas === "Padi" && r.metode === "PM AAS" ? "Padi PM AAS" : r.komoditas} · Desa {namaDesa.get(r.desaId) ?? "-"}
              </p>
              <p className="text-[11px] text-gray-600">
                Tanam {tgl(r.tanggalTanam)} · <b>{formatAngka(r.luas)} ha</b> · {ALASAN_KOREKSI[r.alasan]}
              </p>
              <p className="text-[10px] text-gray-400">
                {r.komoditas === "Padi" && <>{r.jenisLtt} · </>}oleh {r.namaPembuat} · {tglWaktu(r.dibuatPada)}
              </p>
            </div>
            {bisaBatal && <TombolBatalKoreksi id={r.id} />}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function KosongPantau({ children }: { children: ReactNode }) {
  return <p className="mt-6 rounded-2xl border border-dashed border-gray-200 bg-gray-50 p-6 text-center text-sm text-gray-500">{children}</p>;
}

/** Satu kartu tampilan = gabungan tanggal tanam per desa × jenis LTT × metode × status (hitungan tetap per tanggal). */
type Grup = {
  kunci: string;
  desaId: number;
  komoditas: Petak["komoditas"];
  jenis: JenisTanam;
  jenisLtt: string;
  metode: string;
  status: StatusPantau;
  petak: Petak[]; // urut tanggal tanam (lama → baru)
};

function gabung(list: Petak[]): Grup[] {
  const m = new Map<string, Grup>();
  for (const x of list) {
    const k = `${x.desaId}|${x.komoditas}|${x.jenisLtt}|${x.metode}|${x.status}`;
    const g = m.get(k);
    if (g) g.petak.push(x);
    else m.set(k, { kunci: k, desaId: x.desaId, komoditas: x.komoditas, jenis: x.jenis, jenisLtt: x.jenisLtt, metode: x.metode, status: x.status, petak: [x] });
  }
  const hasil = [...m.values()];
  for (const g of hasil) g.petak.sort((a, b) => a.tanggalTanam.localeCompare(b.tanggalTanam));
  // tanam paling lama lebih dulu
  return hasil.sort((a, b) => a.petak[0].tanggalTanam.localeCompare(b.petak[0].tanggalTanam) || a.desaId - b.desaId);
}

function tgl(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${NAMA_BULAN_PENDEK[m - 1]} ${y}`;
}

function tglWaktu(iso: string): string {
  const d = new Date(iso);
  const f = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return f.format(d);
}

function tglPendek(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${NAMA_BULAN_PENDEK[m - 1]}`;
}

function Ringkas({ label, isi, warna, ikon }: { label: string; isi: Petak[]; warna: string; ikon: string }) {
  const luas = isi.reduce((a, x) => a + x.sisa, 0);
  const jmlDesa = new Set(isi.map((x) => x.desaId)).size;
  return (
    <div className={`rounded-2xl border px-2.5 py-3 ${warna}`}>
      <p className="text-[9px] leading-tight font-bold tracking-tight whitespace-nowrap uppercase">
        {ikon} {label}
      </p>
      <p className="mt-1 text-base leading-tight font-extrabold">{formatAngka(luas)} ha</p>
      <p className="text-[10px] font-semibold opacity-80">{jmlDesa} desa</p>
    </div>
  );
}

function Kelompok({ judul, warna, children }: { judul: string; warna: string; children: ReactNode }) {
  return (
    <section>
      <h3 className={`mb-2 text-[11px] font-extrabold tracking-wide uppercase ${warna}`}>{judul}</h3>
      <div className="space-y-2.5">{children}</div>
    </section>
  );
}

function rentangTgl(a: string, b: string): string {
  return a === b ? tgl(a) : `${a.slice(0, 4) === b.slice(0, 4) ? tglPendek(a) : tgl(a)} – ${tgl(b)}`;
}

function rentangAngka(a: number, b: number): string {
  return a === b ? `${a}` : `${a}–${b}`;
}

function Kartu({ g, desa, ppl, bisaLapor }: { g: Grup; desa: string; ppl?: string; bisaLapor: boolean }) {
  const padi = g.komoditas === "Padi";
  const garis =
    g.status === "lewat" ? "border-red-200 bg-white" : g.status === "masa" ? "border-green-200 bg-white" : "border-gray-200 bg-white";
  const satuan = UMUR_PANEN[g.jenis].satuan;
  const awal = g.petak[0];
  const akhir = g.petak[g.petak.length - 1];
  const sisa = g.petak.reduce((a, x) => a + x.sisa, 0);
  const hstMin = Math.min(...g.petak.map((x) => x.hst));
  const hstMaks = Math.max(...g.petak.map((x) => x.hst));

  return (
    <details className={`group rounded-2xl border shadow-sm ${garis}`}>
      <summary className="flex cursor-pointer list-none items-start gap-3 p-3.5 [&::-webkit-details-marker]:hidden">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
            padi ? "border-blue-200 bg-blue-100 text-blue-600" : "border-yellow-200 bg-yellow-100 text-yellow-600"
          }`}
        >
          {padi ? <Wheat size={20} /> : <LeafyGreen size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-gray-800">
            {LABEL_JENIS[g.jenis]} · Desa {desa}
          </p>
          {ppl !== undefined && <p className="truncate text-[11px] font-semibold text-gray-500">PPL: {ppl}</p>}
          <p className={`text-xs font-bold ${g.status === "lewat" ? "text-red-600" : g.status === "masa" ? "text-green-700" : "text-gray-600"}`}>
            {formatAngka(sisa)} ha {g.status === "lewat" ? "belum dilapor panen" : g.status === "masa" ? "dalam masa panen" : ""}
          </p>
          <p className="mt-0.5 text-[11px] text-gray-500">
            Tanam {rentangTgl(awal.tanggalTanam, akhir.tanggalTanam)} ·{" "}
            <b className="font-bold text-gray-700">
              {rentangAngka(hstMin, hstMaks)} {satuan}
            </b>
          </p>
          <p className="text-[11px] text-gray-500">
            {g.status === "belum" ? (
              <>Perkiraan panen mulai {tgl(awal.mulaiPanen)}</>
            ) : (
              <>Masa panen: {rentangTgl(awal.mulaiPanen, akhir.akhirIdeal)}</>
            )}
          </p>
        </div>
        <ChevronDown size={18} className="mt-1 shrink-0 text-gray-400 transition-transform group-open:rotate-180" />
      </summary>

      <div className="border-t border-gray-100 px-3.5 pt-3 pb-3.5 text-xs text-gray-600">
        {padi && (
          <>
            <Rincian label="Jenis LTT" nilai={g.jenisLtt} />
            <Rincian label="Metode tanam" nilai={g.metode === "PM AAS" ? "PM AAS (tabela)" : "Regular"} />
            <div className="my-1.5 border-t border-dashed border-gray-200" />
          </>
        )}
        {g.petak.map((x) => {
          const panen = x.panen.reduce((a, p) => a + p.luas, 0);
          return (
            <div key={x.tanggalTanam} className="py-0.5">
              <Rincian label={`Tanam ${tgl(x.tanggalTanam)} (${x.hst} ${satuan})`} nilai={`${formatAngka(x.sisa)} ha`} />
              {(panen > 0 || x.koreksi > 0) && (
                <p className="pl-2 text-[10px] text-gray-400">
                  dari {formatAngka(x.luasTanam)} ha
                  {panen > 0 && <>, {formatAngka(panen)} ha sudah dilapor panen</>}
                  {x.koreksi > 0 && (
                    <>
                      , {formatAngka(x.koreksi)} ha dikoreksi ({x.alasanKoreksi.map((a) => ALASAN_KOREKSI[a]).join(", ")})
                    </>
                  )}
                </p>
              )}
            </div>
          );
        })}
        <Rincian label={g.status === "lewat" ? "Total belum dilapor panen" : "Total"} nilai={`${formatAngka(sisa)} ha`} tebal />
        {g.status === "belum" && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-gray-500">
            <Hourglass size={12} /> Belum waktunya panen.
          </p>
        )}
      </div>

      {bisaLapor && ((!padi && g.status !== "belum") || g.status === "lewat") && (
        <div className="flex flex-wrap items-center gap-2 px-3.5 pb-3.5">
          {!padi && (
            <Link
              href="/ppl/lapor/jagung?form=baru"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-green-600 px-3.5 text-xs font-bold text-white shadow-sm transition hover:bg-green-700 active:scale-95"
            >
              <NotebookPen size={14} /> Lapor Panen
            </Link>
          )}
          {g.status === "lewat" && (
            <FormKoreksi
              desaId={g.desaId}
              komoditas={g.komoditas}
              jenisLtt={g.jenisLtt}
              metode={g.metode}
              baris={g.petak.map((x) => ({ tanggalTanam: x.tanggalTanam, label: tgl(x.tanggalTanam), sisa: x.sisa }))}
            />
          )}
        </div>
      )}
    </details>
  );
}

function Rincian({ label, nilai, tebal }: { label: string; nilai: string; tebal?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-0.5 ${tebal ? "mt-1 border-t border-gray-100 pt-1.5 font-bold text-gray-800" : ""}`}>
      <span>{label}</span>
      <span className="shrink-0">{nilai}</span>
    </div>
  );
}
