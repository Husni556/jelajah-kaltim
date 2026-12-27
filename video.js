// Rekam putar ulang menjadi berkas video tegak 720 x 1280, langsung di HP
export const bisaVideo = () => typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
export class PerekamVideo {
  constructor(peta, judul, atribusi) {
    this.peta = peta; this.judul = judul; this.atribusi = atribusi;
    this.k = document.createElement('canvas'); this.k.width = 720; this.k.height = 1280; this.x = this.k.getContext('2d');
    this.jenis = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    this.potong = []; this.info = null;
    this.gambar = () => this.lukis(); peta.on('render', this.gambar);
    this.r = new MediaRecorder(this.k.captureStream(30), { mimeType: this.jenis, videoBitsPerSecond: 5e6 });
    this.r.ondataavailable = e => e.data.size && this.potong.push(e.data);
  }
  mulai() { this.r.start(1000); }
  lukis() { // dipanggil di dalam peristiwa render, saat isi kanvas WebGL masih ada
    const { x, peta, info } = this, s = peta.getCanvas(), W = 720, H = 1280, r = Math.max(W / s.width, H / s.height), dx = (W - s.width * r) / 2, dy = (H - s.height * r) / 2;
    x.drawImage(s, dx, dy, s.width * r, s.height * r);
    if (!info) return;
    const d = s.width / s.clientWidth * r, p = peta.project(info.p), px = p.x * d + dx, py = p.y * d + dy;
    x.beginPath(); x.arc(px, py, 15, 0, 7); x.fillStyle = '#c2185b'; x.fill(); x.lineWidth = 6; x.strokeStyle = '#fff'; x.stroke();
    x.fillStyle = '#0f3d3a'; x.fillRect(0, H - 232, W, 232); x.fillStyle = '#fff';
    const f = (w, u) => { x.font = `${w} ${u}px "Barlow Semi Condensed",sans-serif`; };
    f(700, 42); let j = this.judul; while (x.measureText(j).width > W - 72 && j.length > 4) j = j.slice(0, -2).trimEnd() + '…'; x.fillText(j, 36, H - 172);
    info.fakta.forEach(([a, b], i) => { const l = 36 + i * 222; x.fillStyle = '#fff'; f(700, 46); x.fillText(a, l, H - 104); x.fillStyle = '#b9d2c9'; f(500, 26); x.fillText(b, l, H - 70); });
    x.fillStyle = '#b9d2c9'; f(500, 19); x.fillText(this.atribusi, 36, H - 24);
  }
  selesai() { return new Promise(ok => { this.r.onstop = () => { this.peta.off('render', this.gambar); ok(new Blob(this.potong, { type: this.jenis.split(';')[0] })); }; this.r.stop(); }); }
  batal() { this.peta.off('render', this.gambar); if (this.r.state !== 'inactive') this.r.stop(); }
}
