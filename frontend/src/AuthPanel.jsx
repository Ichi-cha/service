import { useState } from 'react';
import { ArrowRight, MapPin, ShieldCheck, Wrench } from 'lucide-react';

export default function AuthPanel({ onSubmit, busy, error }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ nama: '', email: '', password: '', no_telepon: '', role: 'konsumen', alamat: '', lat: '', lng: '' });
  const change = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = (event) => {
    event.preventDefault();
    onSubmit(mode, form);
  };

  return (
    <main className="auth-page">
      <section className="auth-intro">
        <a className="brand brand-light" href="#"><span className="brand-icon"><Wrench size={20} /></span>servisia</a>
        <div className="auth-copy">
          <span className="eyebrow eyebrow-light"><MapPin size={14} /> LAYANAN LOKAL, LEBIH DEKAT</span>
          <h1>Perbaikan elektronik, tanpa repot mencari.</h1>
          <p>Temukan teknisi terpercaya di sekitar Anda, cek area layanan, dan pantau pesanan dalam satu tempat.</p>
          <div className="trust-line"><ShieldCheck size={18} /> Teknisi terhubung langsung dengan kebutuhan Anda</div>
        </div>
        <div className="auth-orbit orbit-one" /><div className="auth-orbit orbit-two" />
      </section>
      <section className="auth-form-wrap">
        <form className="auth-card" onSubmit={submit}>
          <div>
            <p className="eyebrow">MULAI DARI SINI</p>
            <h2>{mode === 'login' ? 'Selamat datang kembali' : 'Buat akun baru'}</h2>
            <p className="muted">{mode === 'login' ? 'Masuk untuk melanjutkan ke Servisia.' : 'Bergabung sebagai konsumen atau teknisi.'}</p>
          </div>
          <div className="auth-tabs">
            <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Masuk</button>
            <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>Daftar</button>
          </div>
          {mode === 'register' && (
            <>
              <label>Nama lengkap<input name="nama" value={form.nama} onChange={change} required placeholder="Nama Anda" /></label>
              <label>Daftar sebagai
                <select name="role" value={form.role} onChange={change}>
                  <option value="konsumen">Konsumen</option><option value="teknisi">Teknisi</option>
                </select>
              </label>
              <label>Nomor telepon<input name="no_telepon" value={form.no_telepon} onChange={change} required placeholder="08xx xxxx xxxx" /></label>
            </>
          )}
          <label>Email<input type="email" name="email" value={form.email} onChange={change} required placeholder="nama@email.com" autoComplete="email" /></label>
          <label>Kata sandi<input type="password" name="password" value={form.password} onChange={change} minLength={mode === 'register' ? 8 : undefined} required placeholder={mode === 'register' ? 'Minimal 8 karakter' : 'Masukkan kata sandi'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
          {mode === 'register' && form.role === 'teknisi' && (
            <>
              <label>Alamat tempat service<input name="alamat" value={form.alamat} onChange={change} required placeholder="Alamat lengkap" /></label>
              <div className="grid grid-cols-2 gap-3">
                <label>Latitude<input type="number" step="any" name="lat" value={form.lat} onChange={change} required placeholder="-6.20" /></label>
                <label>Longitude<input type="number" step="any" name="lng" value={form.lng} onChange={change} required placeholder="106.81" /></label>
              </div>
            </>
          )}
          {error && <div className="alert-error" role="alert">{error}</div>}
          <button className="button-primary w-full justify-center" disabled={busy}>{busy ? 'Memproses...' : mode === 'login' ? 'Masuk ke akun' : 'Buat akun'} <ArrowRight size={17} /></button>
          <p className="fine-print">Dengan melanjutkan, Anda menyetujui ketentuan penggunaan layanan.</p>
        </form>
      </section>
    </main>
  );
}
