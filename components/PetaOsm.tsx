'use client';

/** Peta OpenStreetMap (Leaflet). Isinya digambar ulang dari props; pandangan hanya berpindah bila kunci `fokus` berubah. */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type Titik = { lat: number; lng: number };
export type Kotak = { north: number; south: number; east: number; west: number };
export type Area = {
  key: string; pusat: Titik; radius?: number; polygon?: Titik[];
  warnaIsi: string; warnaGaris: string; isi: number; garis?: number; tebal: number; onClick?: () => void;
};
export type Pin = { key: string; posisi: Titik; warna: string; jari: number; tepi?: number; judul?: string; kelas?: string; onClick?: () => void };
export type Balon = { key: string; posisi: Titik; isi: React.ReactNode; onTutup: () => void };
export type Fokus = { key: string; titik: Titik[]; zoom?: number };

type Props = {
  areas: Area[]; pins: Pin[]; balon: Balon[]; fokus: Fokus; batas: Kotak | null;
  onKlik?: (titik: Titik) => void; onGeser?: (tengah: Titik) => void;
};

function BalonOsm({ peta, balon }: { peta: L.Map; balon: Balon }) {
  const [wadah] = useState(() => document.createElement('div'));
  const tutup = useRef(balon.onTutup);
  const popup = useRef<L.Popup | null>(null);
  useEffect(() => { tutup.current = balon.onTutup; });

  useEffect(() => {
    let dibongkar = false;
    const p = L.popup({ maxWidth: 340, minWidth: 260 }).setContent(wadah).setLatLng(balon.posisi);
    p.on('remove', () => { if (!dibongkar) tutup.current(); });
    p.addTo(peta);
    popup.current = p;
    return () => { dibongkar = true; p.remove(); };
  }, [peta, wadah, balon.posisi.lat, balon.posisi.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // Isi React datang belakangan, jadi ukuran dan letak balon dihitung ulang.
  useEffect(() => { popup.current?.update(); });
  return createPortal(balon.isi, wadah);
}

export default function PetaOsm({ areas, pins, balon, fokus, batas, onKlik, onGeser }: Props) {
  const wadah = useRef<HTMLDivElement>(null);
  const [peta, setPeta] = useState<L.Map | null>(null);
  const lapisan = useRef<L.LayerGroup | null>(null);
  const kejadian = useRef({ onKlik, onGeser });
  useEffect(() => { kejadian.current = { onKlik, onGeser }; });

  useEffect(() => {
    const m = L.map(wadah.current!, { zoomControl: false, attributionControl: false }).setView([-6.2746, 106.8023], 13);
    // Kiri bawah, supaya tidak tertutup panel. Tulisan sumber wajib terlihat.
    L.control.attribution({ position: 'bottomleft' }).addTo(m);
    L.control.zoom({ position: 'bottomleft' }).addTo(m);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    m.on('click', (e) => kejadian.current.onKlik?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    m.on('moveend', () => { const c = m.getCenter(); kejadian.current.onGeser?.({ lat: c.lat, lng: c.lng }); });
    lapisan.current = L.layerGroup().addTo(m);
    setPeta(m);
    return () => {
      // Animasi zoom yang belum selesai akan memanggil peta yang sudah dibongkar (error _leaflet_pos).
      (m as unknown as { _animatingZoom: boolean })._animatingZoom = false;
      m.remove();
      setPeta(null);
    };
  }, []);

  useEffect(() => {
    const grup = lapisan.current;
    if (!peta || !grup) return;
    grup.clearLayers();
    for (const a of areas) {
      // Area tanpa onClick tidak menangkap klik, jadi klik sampai ke peta (dipakai saat menyetel titik pusat).
      const gaya: L.PathOptions = {
        color: a.warnaGaris, opacity: a.garis ?? 0.8, weight: a.tebal, fillColor: a.warnaIsi, fillOpacity: a.isi,
        interactive: Boolean(a.onClick), bubblingMouseEvents: false,
      };
      const bentuk = a.polygon && a.polygon.length > 2 ? L.polygon(a.polygon, gaya) : a.radius ? L.circle(a.pusat, { ...gaya, radius: a.radius }) : null;
      if (!bentuk) continue;
      if (a.onClick) bentuk.on('click', a.onClick);
      bentuk.addTo(grup);
    }
    for (const p of pins) {
      const titik = L.circleMarker(p.posisi, {
        radius: p.jari, color: '#FFFFFF', weight: p.tepi ?? 2, fillColor: p.warna, fillOpacity: 1,
        interactive: Boolean(p.onClick), bubblingMouseEvents: false, className: p.kelas,
      });
      if (p.judul) {
        const teks = document.createElement('span');
        teks.textContent = p.judul; // judul diketik warga, jadi tidak pernah dibaca sebagai HTML
        titik.bindTooltip(teks);
      }
      if (p.onClick) titik.on('click', p.onClick);
      titik.addTo(grup);
    }
  }, [peta, areas, pins]);

  useEffect(() => {
    if (!peta || !fokus.titik.length) return;
    if (fokus.titik.length === 1) peta.setView(fokus.titik[0], fokus.zoom ?? 15);
    else peta.fitBounds(L.latLngBounds(fokus.titik), { padding: [60, 60], maxZoom: 18 });
  }, [peta, fokus.key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!peta) return;
    // Selain super admin, peta tidak bisa digeser jauh dari wilayahnya.
    peta.setMaxBounds(batas ? L.latLngBounds([batas.south, batas.west], [batas.north, batas.east]).pad(0.75) : undefined);
    peta.setMinZoom(batas ? 12 : 3);
  }, [peta, batas?.north, batas?.south, batas?.east, batas?.west]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div ref={wadah} className="absolute inset-0 z-0" />
      {peta && balon.map((b) => <BalonOsm key={b.key} peta={peta} balon={b} />)}
    </>
  );
}
