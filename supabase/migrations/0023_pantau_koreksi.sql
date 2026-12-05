-- =====================================================================
-- SMART LTT — 0023: Koreksi kartu Pantau Tanaman (5 Des 2026)
-- Jalankan di Supabase → SQL Editor SETELAH 0022. Aman diulang.
--
-- PPL bisa mengoreksi kartu 🔴 "lewat waktu" di Pantau Tanaman (/ppl/tanaman), mis. tanaman
-- puso/rusak atau panennya sudah dilaporkan tetapi kartu masih muncul. Koreksi disimpan PER
-- TANGGAL TANAM (desa × komoditas × jenis LTT × metode × tanggal tanam) dan mengurangi sisa
-- "belum dilapor panen" pada perhitungan Pantau Tanaman.
--
-- HANYA memengaruhi Pantau Tanaman — tabel laporan_ltt TIDAK disentuh sama sekali.
-- Koreksi bisa dibatalkan (hapus baris) oleh PPL desa binaan; BPP hanya membaca.
-- =====================================================================

create table if not exists ltt.pantau_koreksi (
  id             serial primary key,
  desa_id        int not null references ltt.desa(id) on delete cascade,
  komoditas      text not null check (komoditas in ('Padi', 'Jagung')),
  jenis_ltt      text not null,           -- nama jenis LTT (mis. 'LTT Reguler'), '-' bila kosong
  metode         text not null,           -- 'Regular' | 'PM AAS' | '-' (Jagung)
  tanggal_tanam  date not null,
  luas           numeric(12, 2) not null check (luas > 0),
  alasan         text not null check (alasan in ('puso', 'sudah_panen', 'lainnya')),
  dibuat_oleh    uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now()
);

create index if not exists idx_pantau_koreksi_desa on ltt.pantau_koreksi(desa_id);

-- RLS: semua anggota membaca (BPP memantau); PPL menambah & membatalkan untuk desa binaannya ----
alter table ltt.pantau_koreksi enable row level security;

drop policy if exists "pantau_koreksi dibaca anggota" on ltt.pantau_koreksi;
create policy "pantau_koreksi dibaca anggota" on ltt.pantau_koreksi
  for select to authenticated
  using (ltt.role_saya() is not null);

drop policy if exists "pantau_koreksi ditambah ppl binaan" on ltt.pantau_koreksi;
create policy "pantau_koreksi ditambah ppl binaan" on ltt.pantau_koreksi
  for insert to authenticated
  with check (
    ltt.role_saya() in ('penyuluh', 'admin_bpp')
    and ltt.is_desa_binaan(desa_id)
    and dibuat_oleh = auth.uid()
  );

drop policy if exists "pantau_koreksi dibatalkan ppl binaan" on ltt.pantau_koreksi;
create policy "pantau_koreksi dibatalkan ppl binaan" on ltt.pantau_koreksi
  for delete to authenticated
  using (ltt.role_saya() in ('penyuluh', 'admin_bpp') and ltt.is_desa_binaan(desa_id));

grant select, insert, delete on ltt.pantau_koreksi to authenticated;
grant all on ltt.pantau_koreksi to service_role;
grant usage, select on sequence ltt.pantau_koreksi_id_seq to authenticated, service_role;

-- Cek
select tablename, policyname, cmd from pg_policies
where schemaname = 'ltt' and tablename = 'pantau_koreksi'
order by policyname;
