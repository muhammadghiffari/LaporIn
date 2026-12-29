const SISI_FOTO = 1600;
/** Foto dari kamera ponsel bisa 5 MB, padahal ukuran ini cukup untuk melihat masalahnya. */
export async function kecilkanFoto(file: File): Promise<string> {
  const foto = await createImageBitmap(file);
  const skala = Math.min(1, SISI_FOTO / Math.max(foto.width, foto.height));
  const kanvas = document.createElement('canvas');
  kanvas.width = Math.round(foto.width * skala);
  kanvas.height = Math.round(foto.height * skala);
  const kuas = kanvas.getContext('2d')!;
  kuas.fillStyle = '#fff'; // JPEG tidak punya bagian tembus pandang
  kuas.fillRect(0, 0, kanvas.width, kanvas.height);
  kuas.drawImage(foto, 0, 0, kanvas.width, kanvas.height);
  foto.close();
  return kanvas.toDataURL('image/jpeg', 0.8);
}
