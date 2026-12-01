import "server-only";
import { CircleCheck, Clock } from "lucide-react";
import { tanggalIsoWIB } from "@/lib/format";
import { sinkronTerakhir, teksSinkron } from "@/lib/sinkron";

/** Label kecil "Sinkron e-Pusluh: Hari ini, 08.15 WIB" — hijau bila hari ini sudah sinkron, kuning bila belum. */
export async function LabelSinkron() {
  const waktu = await sinkronTerakhir();
  const hariIni = waktu !== null && tanggalIsoWIB(waktu) === tanggalIsoWIB();
  return (
    <span
      title="Waktu terakhir data Padi disinkronkan dari e-Pusluh"
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap ${
        hariIni ? "border-green-200 bg-green-50 text-green-700" : "border-amber-200 bg-amber-50 text-amber-700"
      }`}
    >
      {hariIni ? <CircleCheck size={13} /> : <Clock size={13} />}
      Sinkron e-Pusluh: <b>{teksSinkron(waktu, true)}</b>
    </span>
  );
}
