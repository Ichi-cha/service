import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  LocateFixed,
  Lock,
  Mail,
  Map as MapIcon,
  MapPin,
  Phone,
  User,
  X,
} from 'lucide-react';
import { getCoordinates } from './api.js';
import { ServiceMap } from './Maps.jsx';

function parseGoogleMapsInput(rawValue) {
  const text = String(rawValue || '').trim();
  if (!text) return null;

  const atMatch = text.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    return { lat: Number(atMatch[1]), lng: Number(atMatch[2]) };
  }

  const qMatch = text.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (qMatch) {
    return { lat: Number(qMatch[1]), lng: Number(qMatch[2]) };
  }

  const d3Match = text.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (d3Match) {
    return { lat: Number(d3Match[1]), lng: Number(d3Match[2]) };
  }

  const plainMatch = text.match(/^\s*(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)\s*$/);
  if (plainMatch) {
    return { lat: Number(plainMatch[1]), lng: Number(plainMatch[2]) };
  }

  return null;
}

export default function AuthPanel({ onSubmit, busy, error }) {
  const [mode, setMode] = useState('login');
  const [showPassword, setShowPassword] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [gmapsLink, setGmapsLink] = useState('');
  const [locating, setLocating] = useState(false);
  const [locStatus, setLocStatus] = useState('');
  const [form, setForm] = useState({
    nama: '',
    email: '',
    no_telepon: '',
    password: '',
    role: 'konsumen',
    alamat: '',
    lat: '',
    lng: '',
  });

  const updateField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  const handlePickFromMap = (picked) => {
    const lat = Number(picked.lat);
    const lng = Number(picked.lng);
    setForm((current) => ({
      ...current,
      lat,
      lng,
    }));
    setLocStatus(`Titik peta dipilih (${lat.toFixed(6)}, ${lng.toFixed(6)})`);
  };

  const handleGoogleMapsPasteOrChange = (value) => {
    setGmapsLink(value);
    const parsed = parseGoogleMapsInput(value);
    if (parsed && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)) {
      setForm((current) => ({
        ...current,
        lat: parsed.lat,
        lng: parsed.lng,
      }));
      setShowMapPicker(true);
      setLocStatus(
        `Lokasi dari Google Maps terkunci (${parsed.lat.toFixed(6)}, ${parsed.lng.toFixed(6)})`
      );
    }
  };

  const handleUseGps = async () => {
    setLocating(true);
    setLocStatus('');
    try {
      const coords = await getCoordinates();
      const lat = Number(coords.lat);
      const lng = Number(coords.lng);
      setForm((current) => ({
        ...current,
        lat,
        lng,
      }));
      setLocStatus(`Lokasi GPS terkunci (${lat.toFixed(6)}, ${lng.toFixed(6)})`);
    } catch (err) {
      setLocStatus(
        err?.message || 'GPS tidak aktif. Peta dibuka agar Anda bisa memilih titik lokasi.'
      );
      setShowMapPicker(true);
    } finally {
      setLocating(false);
    }
  };

  const handleOpenGoogleMaps = () => {
    let url = 'https://www.google.com/maps';
    if (form.lat !== '' && form.lng !== '') {
      url = `https://www.google.com/maps?q=${Number(form.lat)},${Number(form.lng)}`;
    } else if (form.alamat.trim()) {
      url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        form.alamat.trim()
      )}`;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (mode === 'login') {
      onSubmit('login', { email: form.email, password: form.password });
      return;
    }

    const payload = {
      nama: form.nama,
      email: form.email,
      no_telepon: form.no_telepon,
      password: form.password,
      role: form.role,
      alamat: form.alamat,
    };

    if (form.lat !== '' && form.lng !== '') {
      payload.lat = Number(form.lat);
      payload.lng = Number(form.lng);
      if (form.role === 'konsumen') {
        try {
          const key = `cekteknisi-locked-location:${form.email.trim().toLowerCase()}`;
          const savedData = JSON.stringify({
            lat: Number(form.lat),
            lng: Number(form.lng),
            alamat: form.alamat || 'Lokasi terkunci dari Google Maps / peta pendaftaran',
          });
          localStorage.setItem(key, savedData);
          localStorage.setItem('cekteknisi-last-locked-location', savedData);
        } catch {
          // abaikan error storage
        }
      }
    }

    onSubmit('register', payload);
  };

  const selectedPosition =
    form.lat !== '' && form.lng !== ''
      ? { lat: Number(form.lat), lng: Number(form.lng) }
      : null;

  const isTechnicianRole = form.role === 'teknisi';

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-white text-slate-800 text-lg">
      {/* 1/2 BAGIAN KIRI: Latar biru navy */}
      <section className="relative lg:col-span-6 min-h-screen overflow-hidden bg-[#0b1f3a] text-white p-8 sm:p-10 lg:p-14 flex flex-col justify-between">
        <svg
          viewBox="0 0 720 640"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M0 95 H155 L205 145 H360 L395 180 H540"
            stroke="#60A5FA"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="155" cy="95" r="3.5" fill="#93C5FD" />
          <circle cx="540" cy="180" r="3.5" fill="#93C5FD" />

          <path
            d="M45 260 H190 L235 215 H410"
            stroke="#38BDF8"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="45" cy="260" r="3.5" fill="#7DD3FC" />
          <circle cx="410" cy="215" r="3.5" fill="#7DD3FC" />

          <path
            d="M0 430 H130 L185 485 H335 L370 450 H520"
            stroke="#60A5FA"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="130" cy="430" r="3.5" fill="#93C5FD" />
          <circle cx="520" cy="450" r="3.5" fill="#93C5FD" />

          <path
            d="M90 565 H240 L285 520 H465 L505 560 H680"
            stroke="#38BDF8"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="90" cy="565" r="3.5" fill="#7DD3FC" />
          <circle cx="680" cy="560" r="3.5" fill="#7DD3FC" />

          <path
            d="M270 0 V110 L315 155 V320 L270 365 V640"
            stroke="#60A5FA"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <path
            d="M465 40 V195 L515 245 V410 L465 460 V600"
            stroke="#38BDF8"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </svg>

        <div className="relative z-10">
          <span className="text-2xl font-bold tracking-wide text-blue-200">CekTeknisi</span>
        </div>

        <div className="relative z-10 my-12 lg:my-0 max-w-xl">
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-tight">
            LAYANAN LOKAL LEBIH DEKAT
          </h1>
          <p className="mt-5 text-lg sm:text-xl lg:text-2xl text-blue-100/90 leading-relaxed">
            Temukan teknisi lokal terpercaya untuk perbaikan peralatan elektronik rumah tangga Anda. Hemat waktu, biaya, dan dukung usaha sekitar.
          </p>
        </div>

        <div className="relative z-10 text-base text-blue-200/75">
          CekTeknisi — Platform Service Elektronik Lokal
        </div>
      </section>

      {/* 1/2 BAGIAN KANAN */}
      <section className="lg:col-span-6 min-h-screen w-full bg-white p-7 sm:p-10 lg:p-14 flex flex-col justify-between">
        <div className="w-full">
          <div className="grid grid-cols-2 rounded-2xl bg-slate-100 p-1.5 border border-slate-200">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`py-4 text-lg font-bold rounded-xl transition ${
                mode === 'login'
                  ? 'bg-[#0b1f3a] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`py-4 text-lg font-bold rounded-xl transition ${
                mode === 'register'
                  ? 'bg-[#0b1f3a] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daftar
            </button>
          </div>
        </div>

        <div className="w-full flex-1 flex flex-col justify-center py-8 space-y-8">
          <div>
            <h2 className="text-4xl sm:text-[2.5rem] font-extrabold text-slate-900">
              {mode === 'login' ? 'Masuk' : 'Buat Akun'}
            </h2>
            <p className="mt-2 text-lg sm:text-xl text-slate-600">
              {mode === 'login'
                ? 'Masukkan email dan kata sandi akun Anda.'
                : 'Daftarkan akun baru (Konsumen atau Teknisi terpisah dari akun Admin).'}
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-5 py-4 text-lg text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-7">
            {mode === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-base sm:text-lg font-bold text-slate-700 mb-2.5">
                    Nama Lengkap
                  </label>
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 focus-within:border-[#0b1f3a] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#0b1f3a]/15">
                    <User className="h-5 w-5 shrink-0 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={form.nama}
                      onChange={updateField('nama')}
                      placeholder="Nama lengkap"
                      className="w-full min-w-0 bg-transparent text-lg text-slate-800 placeholder:text-base sm:placeholder:text-lg placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-base sm:text-lg font-bold text-slate-700 mb-2.5">
                    No. Telepon
                  </label>
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 focus-within:border-[#0b1f3a] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#0b1f3a]/15">
                    <Phone className="h-5 w-5 shrink-0 text-slate-400" />
                    <input
                      type="tel"
                      required
                      value={form.no_telepon}
                      onChange={updateField('no_telepon')}
                      placeholder="08xxxxxxxxxx"
                      className="w-full min-w-0 bg-transparent text-lg text-slate-800 placeholder:text-base sm:placeholder:text-lg placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className={mode === 'register' ? 'grid grid-cols-1 sm:grid-cols-2 gap-5' : ''}>
              <div>
                <label className="block text-base sm:text-lg font-bold text-slate-700 mb-2.5">
                  Email
                </label>
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 focus-within:border-[#0b1f3a] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#0b1f3a]/15">
                  <Mail className="h-5 w-5 shrink-0 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={updateField('email')}
                    placeholder="nama@gmail.com"
                    className="w-full min-w-0 bg-transparent text-lg text-slate-800 placeholder:text-base sm:placeholder:text-lg placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-base sm:text-lg font-bold text-slate-700 mb-2.5">
                    Peran Akun
                  </label>
                  <select
                    value={form.role}
                    onChange={updateField('role')}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-lg text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none focus:ring-2 focus-within:ring-[#0b1f3a]/15"
                  >
                    <option value="konsumen">Konsumen (Pelanggan)</option>
                    <option value="teknisi">Teknisi (Penyedia Jasa)</option>
                  </select>
                </div>
              )}
            </div>

            {mode === 'register' && (
              <div className="w-full rounded-2xl border border-blue-200 bg-blue-50/70 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2.5 flex-wrap">
                  <span className="inline-flex items-center gap-2 text-lg font-bold text-[#0b1f3a]">
                    <MapPin className="h-5 w-5" />
                    {isTechnicianRole ? 'Lokasi & Alamat Bengkel / Service Teknisi' : 'Lokasi Pelanggan'}
                  </span>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setShowMapPicker((open) => !open)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] px-4 py-2.5 text-base font-semibold text-white transition"
                    >
                      <MapIcon className="h-4 w-4" />
                      {showMapPicker ? 'Tutup Maps' : 'Buka Maps'}
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenGoogleMaps}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 px-4 py-2.5 text-base font-semibold text-[#0b1f3a] transition"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Google Maps
                    </button>

                    <button
                      type="button"
                      onClick={handleUseGps}
                      disabled={locating}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-60 px-4 py-2.5 text-base font-semibold text-[#0b1f3a] transition"
                    >
                      <LocateFixed className="h-4 w-4" />
                      {locating ? 'Mencari...' : 'GPS'}
                    </button>
                  </div>
                </div>

                {selectedPosition ? (
                  <p className="inline-flex items-center gap-2 text-lg font-semibold text-emerald-700">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    Lokasi terkunci: {selectedPosition.lat.toFixed(6)},{' '}
                    {selectedPosition.lng.toFixed(6)}
                  </p>
                ) : (
                  <p className="text-base sm:text-lg text-slate-600">
                    {locStatus ||
                      (isTechnicianRole
                        ? 'Wajib untuk teknisi: tempel link Google Maps lokasi bengkel atau klik titik di peta.'
                        : 'Buka Google Maps lalu tempel link/koordinatnya di bawah, atau klik titik lokasi langsung di peta.')}
                  </p>
                )}

                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 focus-within:border-[#0b1f3a] focus-within:ring-2 focus-within:ring-[#0b1f3a]/15">
                  <Link2 className="h-5 w-5 shrink-0 text-slate-400" />
                  <input
                    type="text"
                    value={gmapsLink}
                    onChange={(e) => handleGoogleMapsPasteOrChange(e.target.value)}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text') || '';
                      if (pasted) {
                        setTimeout(() => handleGoogleMapsPasteOrChange(pasted), 0);
                      }
                    }}
                    placeholder="Tempel link Google Maps atau koordinat (contoh: -2.1681727, 106.0877073)"
                    className="w-full min-w-0 bg-transparent text-base sm:text-lg text-slate-800 placeholder:text-base placeholder:text-slate-400 focus:outline-none"
                  />
                </div>

                {showMapPicker && (
                  <div className="w-full rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between text-base font-semibold text-slate-700 px-1">
                      <span>Klik langsung pada peta untuk mengunci titik lokasi</span>
                      <button
                        type="button"
                        onClick={() => setShowMapPicker(false)}
                        aria-label="Tutup peta"
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>
                    <div className="overflow-hidden rounded-xl border border-slate-200">
                      <ServiceMap
                        technicians={[]}
                        position={selectedPosition}
                        onPick={handlePickFromMap}
                        className="h-[420px] sm:h-[460px] w-full"
                      />
                    </div>
                  </div>
                )}

                <input
                  type="text"
                  required={isTechnicianRole}
                  value={form.alamat}
                  onChange={updateField('alamat')}
                  placeholder={
                    isTechnicianRole
                      ? 'Alamat lengkap bengkel / lokasi service (wajib untuk teknisi)'
                      : 'Catatan patokan / alamat singkat (opsional)'
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-4 text-lg text-slate-800 placeholder:text-base sm:placeholder:text-lg placeholder:text-slate-400 focus:border-[#0b1f3a] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-base sm:text-lg font-bold text-slate-700 mb-2.5">
                Kata Sandi
              </label>
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 focus-within:border-[#0b1f3a] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#0b1f3a]/15">
                <Lock className="h-5 w-5 shrink-0 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'register' ? 8 : undefined}
                  value={form.password}
                  onChange={updateField('password')}
                  placeholder={mode === 'register' ? 'Minimal 8 karakter' : 'Kata sandi'}
                  className="w-full min-w-0 flex-1 bg-transparent text-lg text-slate-800 placeholder:text-base sm:placeholder:text-lg placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Tampilkan atau sembunyikan kata sandi"
                  className="shrink-0 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] disabled:opacity-60 text-white font-bold text-lg py-4.5 px-6 transition"
              >
                {busy ? 'Memproses...' : mode === 'login' ? 'Masuk' : 'Daftar'}
                <ArrowRight className="h-5 w-5" />
              </button>
            </div>
          </form>
        </div>

        <div className="pt-6 border-t border-slate-200 flex items-center justify-between gap-2 text-base text-slate-500">
          <span>CekTeknisi • Akses Akun</span>
          <span>{mode === 'login' ? 'Belum punya akun? Klik Daftar' : 'Sudah punya akun? Klik Masuk'}</span>
        </div>
      </section>
    </div>
  );
}