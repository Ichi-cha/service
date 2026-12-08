import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  CreditCard,
  Film,
  ImagePlus,
  LogOut,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  Send,
  Star,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { ServiceMap } from './Maps.jsx';

const API_BASE = 'http://localhost:4000';

const statusLabels = {
  menunggu: 'Menunggu',
  diterima: 'Diterima',
  diproses: 'Diproses',
  selesai: 'Selesai',
  dibatalkan: 'Dibatalkan',
};

const paymentStatusLabels = {
  belum_dibayar: 'Belum Dibayar',
  menunggu_konfirmasi: 'Menunggu Konfirmasi',
  lunas: 'Lunas',
};

const paymentMethodLabels = {
  tunai: 'Tunai',
  transfer_bank: 'Transfer Bank',
  qris: 'QRIS',
  ewallet: 'E-Wallet',
};

const paymentDestinationInfo = {
  transfer_bank: {
    title: 'Nomor Rekening Tujuan Transfer Bank',
    provider: 'Bank BCA',
    number: '7120849510',
    holder: 'a.n. CekTeknisi Service Elektronik',
  },
  ewallet: {
    title: 'Nomor Tujuan E-Wallet (DANA / OVO / GoPay)',
    provider: 'DANA / OVO / GoPay',
    number: '081278904321',
    holder: 'a.n. CekTeknisi Official',
  },
};

function QrisCodeBox({ orderId, amount }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 180;
    const cells = 21;
    const cellSize = size / cells;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    const drawFinder = (startRow, startCol) => {
      ctx.fillStyle = '#0b1f3a';
      ctx.fillRect(
        startCol * cellSize,
        startRow * cellSize,
        7 * cellSize,
        7 * cellSize
      );
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(
        (startCol + 1) * cellSize,
        (startRow + 1) * cellSize,
        5 * cellSize,
        5 * cellSize
      );
      ctx.fillStyle = '#0b1f3a';
      ctx.fillRect(
        (startCol + 2) * cellSize,
        (startRow + 2) * cellSize,
        3 * cellSize,
        3 * cellSize
      );
    };

    const isFinderArea = (r, c) =>
      (r < 8 && c < 8) || (r < 8 && c >= cells - 8) || (r >= cells - 8 && c < 8);

    const seedText = `CEKTEKNISI-QRIS-${orderId || 0}-${Number(amount || 0)}`;
    let hash = 2166136261;
    for (let i = 0; i < seedText.length; i += 1) {
      hash ^= seedText.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    ctx.fillStyle = '#0b1f3a';
    for (let r = 0; r < cells; r += 1) {
      for (let c = 0; c < cells; c += 1) {
        if (isFinderArea(r, c)) continue;
        hash = (hash ^ (r * 31 + c * 17)) >>> 0;
        hash = Math.imul(hash, 1664525) + 1013904223;
        if ((hash >>> 31) === 1) {
          ctx.fillRect(
            c * cellSize,
            r * cellSize,
            Math.ceil(cellSize),
            Math.ceil(cellSize)
          );
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, cells - 7);
    drawFinder(cells - 7, 0);
  }, [orderId, amount]);

  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex flex-col items-center text-center space-y-2">
      <p className="text-xs font-bold uppercase tracking-wider text-[#0b1f3a]">
        QR Code Pembayaran QRIS (Simulasi)
      </p>
      <div className="rounded-xl bg-white p-2.5 border border-slate-200 shadow-xs">
        <canvas
          ref={canvasRef}
          width={180}
          height={180}
          className="block rounded-lg"
        />
      </div>
      <p className="text-xs font-semibold text-slate-700">
        NMID: ID1026009841201 • CekTeknisi Elektronik
      </p>
      <p className="text-xs font-bold text-[#0b1f3a]">
        Nominal: Rp {Number(amount || 0).toLocaleString('id-ID')}
      </p>
    </div>
  );
}

function getAuthToken() {
  return (
    localStorage.getItem('service-token') ||
    localStorage.getItem('token') ||
    sessionStorage.getItem('service-token') ||
    sessionStorage.getItem('token') ||
    ''
  );
}

function buildAuthHeaders(extra = {}) {
  const token = getAuthToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

function resolveMediaUrl(url) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
}

function extractOrderBillInfo(order) {
  if (!order || typeof order !== 'object') {
    return { amount: 0, status: 'belum_dibayar', hasBill: false };
  }
  const rawAmount =
    order.tagihan_amount ??
    order.payment_amount ??
    order.bill_amount ??
    order.amount ??
    order.payment?.amount ??
    0;
  const amount = Number(rawAmount) || 0;
  const status =
    order.payment_status ??
    order.tagihan_status ??
    order.payment?.status ??
    'belum_dibayar';
  const hasBill = amount > 0;
  return { amount, status, hasBill };
}

export default function ConsumerDashboardView({
  user,
  categories = [],
  technicians = [],
  orders = [],
  categoryId = '',
  onCategoryChange,
  location,
  onPickLocation,
  onSearch,
  searching = false,
  hasSearched = false,
  selectedTechnician,
  onSelectTechnician,
  onCloseTechnician,
  booking,
  onBookingChange,
  onCreateOrder,
  submittingOrder = false,
  onCancelOrder,
  onReviewOrder,
  onRefreshOrders,
  onLogout,
}) {
  const [showSearchResults, setShowSearchResults] = useState(false);

  // Modal Chat & Badge Unread
  const [chatOrder, setChatOrder] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chatText, setChatText] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);
  const [sendingChat, setSendingChat] = useState(false);
  const [chatError, setChatError] = useState('');
  const [unreadChatCounts, setUnreadChatCounts] = useState({});
  const initializedOrdersRef = useRef(new Set());
  const chatEndRef = useRef(null);

  // Bubble Penanda Tagihan Masuk & Status Tagihan per Pesanan
  const [incomingBillBadges, setIncomingBillBadges] = useState({});
  const [orderBillMap, setOrderBillMap] = useState({});
  const [reviewedOrderIds, setReviewedOrderIds] = useState(new Set());

  // Modal Pembayaran
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [paymentData, setPaymentData] = useState(null);
  const [payMethod, setPayMethod] = useState('transfer_bank');
  const [payProofFile, setPayProofFile] = useState(null);
  const [copiedDestination, setCopiedDestination] = useState(false);
  const [loadingPayment, setLoadingPayment] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState('');
  const [paymentSuccessPopup, setPaymentSuccessPopup] = useState(false);

  // Pop-up Notifikasi Chat Balasan & Tagihan Pembayaran
  const [incomingNotification, setIncomingNotification] = useState(null);
  const seenChatIdsRef = useRef(new Set());
  const seenPaymentSnapshotsRef = useRef(new Map());
  const chatOrderIdRef = useRef(null);
  const paymentOrderIdRef = useRef(null);
  const reviewOrderIdRef = useRef(null);

  // Modal Rating & Ulasan
  const [reviewOrder, setReviewOrder] = useState(null);
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [imageFiles, setImageFiles] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const [videoFile, setVideoFile] = useState(null);
  const [videoPreview, setVideoPreview] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');

  const consumerName = user?.nama || 'Pelanggan';
  const consumerEmail = user?.email || '';
  const consumerPhone = user?.no_telepon || 'Nomor HP belum diatur';

  useEffect(() => {
    chatOrderIdRef.current = chatOrder?.id || null;
  }, [chatOrder?.id]);

  useEffect(() => {
    paymentOrderIdRef.current = paymentOrder?.id || null;
  }, [paymentOrder?.id]);

  useEffect(() => {
    reviewOrderIdRef.current = reviewOrder?.id || null;
  }, [reviewOrder?.id]);

  const isTechnicianMessage = (msg) =>
    msg.sender_role === 'teknisi' ||
    msg.sender_role === 'technician' ||
    (user?.id && msg.sender_id && msg.sender_id !== user.id);

  const clearUnreadForOrder = (orderId) => {
    if (!orderId) return;
    setUnreadChatCounts((prev) => {
      if (!prev[orderId]) return prev;
      const next = { ...prev };
      delete next[orderId];
      return next;
    });
  };

  const handleSearchClick = async () => {
    setShowSearchResults(true);
    if (onSearch) {
      await onSearch();
    }
  };

  // --- CHAT HANDLERS ---
  const fetchMessages = async (orderId, silent = false) => {
    if (!orderId) return;
    if (!silent) setLoadingChat(true);
    setChatError('');
    try {
      const res = await fetch(`${API_BASE}/api/orders/${orderId}/messages`, {
        headers: buildAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memuat pesan.');
      const list = Array.isArray(data.messages)
        ? data.messages
        : Array.isArray(data)
        ? data
        : [];
      list.forEach((m, i) => {
        const key = m.id != null ? `${orderId}-id-${m.id}` : `${orderId}-idx-${i}`;
        seenChatIdsRef.current.add(key);
      });
      initializedOrdersRef.current.add(orderId);
      setMessages(list);
      if (chatOrderIdRef.current === orderId) {
        clearUnreadForOrder(orderId);
      }
    } catch (err) {
      if (!silent) setChatError(err.message || 'Gagal memuat pesan.');
    } finally {
      if (!silent) setLoadingChat(false);
    }
  };

  const openChatModal = async (order) => {
    setIncomingNotification(null);
    clearUnreadForOrder(order.id);
    setChatOrder(order);
    setChatText('');
    setMessages([]);
    await fetchMessages(order.id);
  };

  useEffect(() => {
    if (!chatOrder?.id) return;
    const interval = setInterval(() => {
      fetchMessages(chatOrder.id, true);
    }, 3000);
    return () => clearInterval(interval);
  }, [chatOrder?.id]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendChat = async (e) => {
    e.preventDefault();
    if (!chatOrder?.id || !chatText.trim()) return;
    setSendingChat(true);
    setChatError('');
    try {
      const res = await fetch(`${API_BASE}/api/orders/${chatOrder.id}/messages`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ message: chatText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengirim pesan.');
      setChatText('');
      clearUnreadForOrder(chatOrder.id);
      await fetchMessages(chatOrder.id, true);
    } catch (err) {
      setChatError(err.message || 'Gagal mengirim pesan.');
    } finally {
      setSendingChat(false);
    }
  };

  // --- PAYMENT HANDLERS ---
  const openPaymentModal = async (order) => {
    setIncomingNotification(null);
    setPaymentOrder(order);
    setPaymentData(null);
    setPayProofFile(null);
    setCopiedDestination(false);
    setPaymentError('');
    setPaymentSuccess('');
    setPaymentSuccessPopup(false);
    setLoadingPayment(true);
    try {
      const res = await fetch(`${API_BASE}/api/orders/${order.id}/payment`, {
        headers: buildAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memuat detail pembayaran.');
      const pay = data.payment || data;
      const amount = Number(pay?.amount || 0);
      const status = pay?.status || 'belum_dibayar';
      seenPaymentSnapshotsRef.current.set(
        order.id,
        `${amount}|${status}|${pay?.method || ''}|${pay?.proof_url || ''}`
      );
      setOrderBillMap((prev) => ({
        ...prev,
        [order.id]: { amount, status, hasBill: amount > 0 },
      }));
      setPaymentData(pay);
      if (pay?.method) setPayMethod(pay.method);
    } catch (err) {
      setPaymentError(err.message || 'Gagal memuat detail pembayaran.');
    } finally {
      setLoadingPayment(false);
    }
  };

  // --- POLLING NOTIFIKASI CHAT BALASAN & TAGIHAN PEMBAYARAN ---
  useEffect(() => {
    const watchOrders = (orders || []).filter((o) => o && o.id && o.status !== 'dibatalkan');
    if (watchOrders.length === 0) return;

    let cancelled = false;

    const checkUpdates = async () => {
      for (const order of watchOrders) {
        if (cancelled) return;

        // 1. Cek pesan balasan dari teknisi & hitung unread badge
        try {
          const msgRes = await fetch(`${API_BASE}/api/orders/${order.id}/messages`, {
            headers: buildAuthHeaders(),
          });
          if (msgRes.ok) {
            const msgData = await msgRes.json();
            const list = Array.isArray(msgData.messages)
              ? msgData.messages
              : Array.isArray(msgData)
              ? msgData
              : [];

            if (!initializedOrdersRef.current.has(order.id)) {
              initializedOrdersRef.current.add(order.id);
              list.forEach((m, idx) => {
                const key = m.id != null ? `${order.id}-id-${m.id}` : `${order.id}-idx-${idx}`;
                seenChatIdsRef.current.add(key);
              });

              let trailingUnreplied = 0;
              for (let i = list.length - 1; i >= 0; i -= 1) {
                if (isTechnicianMessage(list[i])) {
                  trailingUnreplied += 1;
                } else {
                  break;
                }
              }

              if (trailingUnreplied > 0 && chatOrderIdRef.current !== order.id) {
                setUnreadChatCounts((prev) => ({
                  ...prev,
                  [order.id]: trailingUnreplied,
                }));
              }
            } else {
              let newlyArrivedTechCount = 0;
              let latestTechMsg = null;

              list.forEach((m, idx) => {
                const key = m.id != null ? `${order.id}-id-${m.id}` : `${order.id}-idx-${idx}`;
                const alreadySeen = seenChatIdsRef.current.has(key);
                seenChatIdsRef.current.add(key);

                if (!alreadySeen) {
                  if (isTechnicianMessage(m)) {
                    newlyArrivedTechCount += 1;
                    latestTechMsg = m;
                  } else {
                    clearUnreadForOrder(order.id);
                  }
                }
              });

              if (
                newlyArrivedTechCount > 0 &&
                chatOrderIdRef.current !== order.id &&
                !reviewOrderIdRef.current
              ) {
                setUnreadChatCounts((prev) => ({
                  ...prev,
                  [order.id]: (prev[order.id] || 0) + newlyArrivedTechCount,
                }));

                setIncomingNotification({
                  type: 'chat',
                  order,
                  title: 'Chat Balasan Baru',
                  sender: order.nama_teknisi || 'Teknisi',
                  message: latestTechMsg?.message || 'Teknisi mengirimkan pesan baru.',
                });
              }
            }
          }
        } catch {
          // Abaikan error jaringan sementara saat polling
        }

        // 2. Cek tagihan / pembaruan pembayaran & bubble penanda tagihan masuk
        try {
          const payRes = await fetch(`${API_BASE}/api/orders/${order.id}/payment`, {
            headers: buildAuthHeaders(),
          });
          if (payRes.ok) {
            const payData = await payRes.json();
            const pay = payData.payment || payData;
            const amount = Number(pay?.amount || 0);
            const status = pay?.status || 'belum_dibayar';
            const hasBill = amount > 0;
            const showBillBubble = hasBill && status === 'belum_dibayar';

            setOrderBillMap((prev) => ({
              ...prev,
              [order.id]: { amount, status, hasBill },
            }));

            setIncomingBillBadges((prev) => {
              if (Boolean(prev[order.id]) === showBillBubble) return prev;
              const next = { ...prev };
              if (showBillBubble) {
                next[order.id] = true;
              } else {
                delete next[order.id];
              }
              return next;
            });

            const snapshot = `${amount}|${status}|${pay?.method || ''}|${pay?.proof_url || ''}`;
            const prevSnapshot = seenPaymentSnapshotsRef.current.get(order.id);
            seenPaymentSnapshotsRef.current.set(order.id, snapshot);

            const hasMeaningfulUpdate =
              prevSnapshot !== undefined &&
              prevSnapshot !== snapshot &&
              (amount > 0 ||
                status === 'menunggu_konfirmasi' ||
                status === 'lunas');

            if (
              hasMeaningfulUpdate &&
              paymentOrderIdRef.current !== order.id &&
              !reviewOrderIdRef.current
            ) {
              setIncomingNotification({
                type: 'payment',
                order,
                title: 'Tagihan & Info Pembayaran',
                sender: order.nama_teknisi || 'Teknisi',
                amount,
                statusLabel:
                  paymentStatusLabels[status] || status || 'Belum Dibayar',
                message:
                  amount > 0
                    ? `Tagihan service sebesar Rp ${amount.toLocaleString('id-ID')} (${
                        paymentStatusLabels[status] || 'Belum Dibayar'
                      }).`
                    : `Status pembayaran diperbarui menjadi ${
                        paymentStatusLabels[status] || 'Belum Dibayar'
                      }.`,
              });
            }
          }
        } catch {
          // Abaikan error jaringan sementara saat polling
        }
      }
    };

    checkUpdates();
    const timer = setInterval(checkUpdates, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [orders, user?.id]);

  const handleCopyDestination = async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDestination(true);
      setTimeout(() => setCopiedDestination(false), 1800);
    } catch {
      setCopiedDestination(false);
    }
  };

  const handleSubmitPayment = async (e) => {
    e.preventDefault();
    if (!paymentOrder?.id) return;
    setSubmittingPayment(true);
    setPaymentError('');
    setPaymentSuccess('');
    setPaymentSuccessPopup(false);
    try {
      const formData = new FormData();
      formData.append('method', payMethod);
      if (payProofFile) {
        formData.append('proof', payProofFile);
      }
      const res = await fetch(`${API_BASE}/api/orders/${paymentOrder.id}/payment`, {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengirim pembayaran.');
      const updatedPay = data.payment || data;
      setPaymentData(updatedPay);
      setPayProofFile(null);
      setIncomingBillBadges((prev) => {
        if (!prev[paymentOrder.id]) return prev;
        const next = { ...prev };
        delete next[paymentOrder.id];
        return next;
      });
      setPaymentSuccess('Terimakasih pembayaran anda sudah berhasil');
      setPaymentOrder(null);
      setPaymentSuccessPopup(true);
      if (onRefreshOrders) await onRefreshOrders();
    } catch (err) {
      setPaymentError(err.message || 'Gagal mengirim pembayaran.');
    } finally {
      setSubmittingPayment(false);
    }
  };

  // --- REVIEW HANDLERS ---
  const openReviewModal = (order) => {
    setIncomingNotification(null);
    imagePreviews.forEach((url) => URL.revokeObjectURL(url));
    if (videoPreview) URL.revokeObjectURL(videoPreview);

    setReviewOrder(order);
    setRating(5);
    setHoverRating(0);
    setComment('');
    setImageFiles([]);
    setImagePreviews([]);
    setVideoFile(null);
    setVideoPreview('');
    setReviewError('');
  };

  const closeReviewModal = () => {
    imagePreviews.forEach((url) => URL.revokeObjectURL(url));
    if (videoPreview) URL.revokeObjectURL(videoPreview);
    setReviewOrder(null);
    setImageFiles([]);
    setImagePreviews([]);
    setVideoFile(null);
    setVideoPreview('');
    setReviewError('');
  };

  const handleImagesChange = (e) => {
    const files = Array.from(e.target.files || []);
    imagePreviews.forEach((url) => URL.revokeObjectURL(url));
    setImageFiles(files);
    setImagePreviews(files.map((file) => URL.createObjectURL(file)));
  };

  const handleVideoChange = (e) => {
    const file = e.target.files?.[0] || null;
    if (videoPreview) URL.revokeObjectURL(videoPreview);
    setVideoFile(file);
    setVideoPreview(file ? URL.createObjectURL(file) : '');
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!reviewOrder?.id) return;
    setSubmittingReview(true);
    setReviewError('');
    try {
      const formData = new FormData();
      formData.append('rating', String(rating));
      formData.append('comment', comment.trim());
      imageFiles.forEach((file) => {
        formData.append('images', file);
      });
      if (videoFile) {
        formData.append('video', videoFile);
      }

      const res = await fetch(`${API_BASE}/api/orders/${reviewOrder.id}/reviews`, {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengirim ulasan.');

      const submittedId = reviewOrder.id;
      setReviewedOrderIds((prev) => {
        const next = new Set(prev);
        next.add(submittedId);
        return next;
      });
      setIncomingNotification(null);
      closeReviewModal();
      if (onReviewOrder) onReviewOrder(submittedId, data);
      if (onRefreshOrders) await onRefreshOrders();
    } catch (err) {
      setReviewError(err.message || 'Gagal mengirim ulasan.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const shouldShowList = showSearchResults || hasSearched || Boolean(selectedTechnician);
  const activeDestination = paymentDestinationInfo[payMethod] || null;

  const billAmount = Number(paymentData?.amount || 0);
  const currentPayStatus = paymentData?.status || 'belum_dibayar';
  const hasNoBill = billAmount <= 0 && currentPayStatus === 'belum_dibayar';
  const alreadySubmittedOrPaid =
    currentPayStatus === 'menunggu_konfirmasi' || currentPayStatus === 'lunas';
  const canSubmitPaymentForm = !hasNoBill && !alreadySubmittedOrPaid;

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-slate-100 text-slate-800 text-[17px]">
      {/* 1/4 BAGIAN KIRI: Kotak Profil + Riwayat Pesanan Service */}
      <aside className="relative lg:col-span-3 overflow-hidden bg-[#0b1f3a] text-white p-6 sm:p-7 flex flex-col justify-between">
        <svg
          viewBox="0 0 360 720"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M0 110 H95 L135 150 H260"
            stroke="#60A5FA"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="95" cy="110" r="3" fill="#93C5FD" />
          <path
            d="M40 310 H150 L190 270 H320"
            stroke="#38BDF8"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="320" cy="270" r="3" fill="#7DD3FC" />
          <path
            d="M0 520 H120 L165 565 H295"
            stroke="#60A5FA"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="120" cy="520" r="3" fill="#93C5FD" />
        </svg>

        <div className="relative z-10 space-y-6">
          {/* Kotak Profil Pelanggan */}
          <div className="rounded-2xl bg-white/10 border border-white/15 p-5">
            <div className="flex items-center gap-3.5">
              <div className="h-13 w-13 rounded-2xl bg-blue-500/25 border border-blue-300/35 flex items-center justify-center text-lg font-bold text-blue-100 shrink-0">
                {consumerName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <span className="inline-block rounded-md bg-blue-400/20 px-2.5 py-1 text-xs font-semibold uppercase tracking-wider text-blue-200">
                  Profil Pelanggan
                </span>
                <h2 className="mt-1.5 text-lg font-bold text-white truncate">
                  {consumerName}
                </h2>
              </div>
            </div>

            <div className="mt-4 pt-3.5 border-t border-white/10 space-y-2.5 text-[15px] text-blue-100/95">
              <div className="flex items-center gap-2.5 truncate">
                <User className="h-4 w-4 text-blue-300 shrink-0" />
                <span className="truncate">{consumerEmail || 'Akun Pelanggan'}</span>
              </div>
              <div className="flex items-center gap-2.5 truncate">
                <Phone className="h-4 w-4 text-blue-300 shrink-0" />
                <span className="truncate">{consumerPhone}</span>
              </div>
              {location && (
                <div className="flex items-center gap-2.5 truncate text-blue-200">
                  <MapPin className="h-4 w-4 text-blue-300 shrink-0" />
                  <span className="truncate">
                    Lokasi terkunci ({Number(location.lat).toFixed(4)}, {Number(location.lng).toFixed(4)})
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Daftar Riwayat Pesanan Service */}
          <div className="rounded-2xl bg-white/5 border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Clock3 className="h-5 w-5 text-blue-300 shrink-0" />
                <h3 className="text-[15px] font-bold uppercase tracking-wider text-blue-100">
                  Riwayat Pesanan Service
                </h3>
              </div>
              <span className="rounded-full bg-blue-400/20 px-3 py-1 text-xs font-bold text-blue-100">
                {orders.length}
              </span>
            </div>

            {orders.length > 0 ? (
              <div className="max-h-[520px] overflow-y-auto pr-1 space-y-3.5">
                {orders.map((order) => {
                  const unreadCount = unreadChatCounts[order.id] || 0;
                  const fallbackBill = extractOrderBillInfo(order);
                  const trackedBill = orderBillMap[order.id];
                  const hasIncomingBill =
                    Boolean(incomingBillBadges[order.id]) ||
                    (trackedBill
                      ? trackedBill.hasBill && trackedBill.status === 'belum_dibayar'
                      : fallbackBill.hasBill && fallbackBill.status === 'belum_dibayar');
                  const canLeaveReview =
                    order.status === 'selesai' ||
                    Boolean(trackedBill?.hasBill) ||
                    fallbackBill.hasBill;
                  const isAlreadyReviewed =
                    Boolean(order.reviewed) || reviewedOrderIds.has(order.id);

                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl bg-white/10 border border-white/10 p-4 text-[15px] space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          <p className="font-bold text-white text-base truncate">
                            {order.nama_teknisi || 'Teknisi'}
                          </p>
                          <p className="text-blue-200/90 text-sm font-medium truncate">
                            {order.nama_kategori || 'Service'}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-lg bg-blue-400/20 border border-blue-300/25 px-3 py-1 text-xs font-semibold text-blue-100">
                          {statusLabels[order.status] || order.status}
                        </span>
                      </div>

                      {order.deskripsi_kerusakan && (
                        <p className="text-blue-100/90 text-sm leading-relaxed line-clamp-2">
                          {order.deskripsi_kerusakan}
                        </p>
                      )}

                      <p className="text-sm text-blue-200/80 truncate">
                        {order.alamat || '-'}
                      </p>

                      <div className="pt-1.5 flex items-center gap-2 flex-wrap">
                        {order.status !== 'dibatalkan' && (
                          <button
                            type="button"
                            onClick={() => openChatModal(order)}
                            className="relative inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-blue-500/40 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white transition"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            Chat
                            {unreadCount > 0 && (
                              <span
                                aria-label={`${unreadCount} pesan masuk`}
                                className="ml-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-none text-white shadow-sm"
                              >
                                {unreadCount}
                              </span>
                            )}
                          </button>
                        )}

                        {order.status !== 'dibatalkan' && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(order)}
                            className="relative inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-blue-500/40 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white transition"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            Bayar
                            {hasIncomingBill && (
                              <span
                                title="Tagihan masuk dari teknisi"
                                aria-label="1 tagihan masuk"
                                className="ml-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-none text-white shadow-sm"
                              >
                                1
                              </span>
                            )}
                          </button>
                        )}

                        {canLeaveReview && !isAlreadyReviewed && (
                          <button
                            type="button"
                            onClick={() => openReviewModal(order)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-500/25 hover:bg-blue-500/40 border border-blue-300/30 px-3 py-1.5 text-xs font-semibold text-white transition"
                          >
                            <Star className="h-3.5 w-3.5" />
                            Ulasan
                          </button>
                        )}

                        {canLeaveReview && isAlreadyReviewed && (
                          <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/20 border border-emerald-300/25 px-3 py-1.5 text-xs font-semibold text-emerald-100">
                            <Check className="h-3.5 w-3.5" />
                            Diulas
                          </span>
                        )}

                        {order.status === 'menunggu' && onCancelOrder && (
                          <button
                            type="button"
                            onClick={async () => {
                              await onCancelOrder(order.id);
                              if (onRefreshOrders) await onRefreshOrders();
                            }}
                            className="rounded-xl bg-white/10 hover:bg-red-500/30 border border-white/15 px-3 py-1.5 text-xs font-semibold text-blue-100 hover:text-white transition"
                          >
                            Batalkan
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[15px] text-blue-200/80 py-2">
                Belum ada riwayat pesanan service.
              </p>
            )}
          </div>
        </div>

        {/* Tombol Keluar */}
        <div className="relative z-10 pt-5 mt-6 border-t border-white/10 flex items-center justify-between gap-2">
          <span className="text-xs text-blue-200/75">CekTeknisi • Pelanggan</span>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-4 py-2 text-xs font-semibold text-white transition"
            >
              <LogOut className="h-4 w-4" />
              Keluar
            </button>
          )}
        </div>
      </aside>

      {/* 3/4 BAGIAN KANAN: Pilih Teknisi yang Diperlukan + Maps Teknisi Terdekat + Daftar Teknisi */}
      <main className="lg:col-span-9 p-6 sm:p-8 lg:p-9 bg-slate-100 space-y-6">
        {/* 1. Panel Pilih Teknisi yang Diperlukan */}
        <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-3.5">
              <div className="h-12 w-12 rounded-2xl bg-[#0b1f3a] text-white flex items-center justify-center shrink-0">
                <Search className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                  TEMUKAN TEKNISI
                </h1>
                <p className="text-[15px] text-slate-600 mt-0.5">
                  Lokasi Anda sudah terkunci saat pendaftaran. Pilih kategori teknisi yang dibutuhkan lalu tekan Cari teknisi.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-8">
              <label className="block text-[15px] font-semibold text-slate-700 mb-2">
                Kategori teknisi yang diperlukan
              </label>
              <select
                value={categoryId}
                onChange={(event) =>
                  onCategoryChange && onCategoryChange(event.target.value)
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-base text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none"
              >
                <option value="">Semua kategori teknisi</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.nama_kategori}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4">
              <button
                type="button"
                onClick={handleSearchClick}
                disabled={searching}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] disabled:opacity-60 text-white text-[15px] font-semibold py-3.5 px-5 transition"
              >
                <Search className="h-4 w-4" />
                {searching ? 'Mencari...' : 'Cari teknisi'}
              </button>
            </div>
          </div>
        </section>

        {/* 2. Maps Teknisi di Sekitar */}
        <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Peta Lokasi
              </p>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                Titik teknisi terdekat dari lokasi Anda
              </h2>
            </div>
            <span className="rounded-full bg-blue-50 border border-blue-200 px-4 py-1 text-sm font-semibold text-[#0b1f3a]">
              {technicians.length} teknisi
            </span>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200">
            <ServiceMap
              technicians={technicians}
              position={location}
              onPick={onPickLocation}
              className="h-[560px] lg:h-[640px] w-full"
            />
          </div>

          <p className="inline-flex items-center gap-2 text-[15px] text-slate-600">
            <MapPin className="h-4 w-4 text-[#0b1f3a]" />
            Menampilkan teknisi di sekitar titik lokasi pelanggan yang terkunci
          </p>
        </section>

        {/* 3. Daftar Nama Teknisi di Sekitar Kita */}
        {shouldShowList && (
          <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  Hasil Pencarian
                </p>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                  Daftar teknisi terdekat
                </h2>
              </div>
              <span className="rounded-full bg-slate-100 border border-slate-200 px-4 py-1 text-sm font-semibold text-slate-700">
                {technicians.length} ditemukan
              </span>
            </div>

            {technicians.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {technicians.map((technician) => {
                  const isSelected = selectedTechnician?.id === technician.id;
                  return (
                    <article
                      key={technician.id}
                      className={`rounded-2xl border p-5 transition ${
                        isSelected
                          ? 'border-[#0b1f3a] bg-blue-50/40'
                          : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="h-12 w-12 rounded-xl bg-[#0b1f3a] text-white flex items-center justify-center font-bold text-base shrink-0">
                            {technician.nama?.charAt(0)?.toUpperCase() || 'T'}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h3 className="font-bold text-base sm:text-lg text-slate-900 truncate">
                                {technician.nama}
                              </h3>
                              <BadgeCheck className="h-4 w-4 text-blue-700 shrink-0" />
                            </div>
                            <p className="text-[15px] text-slate-600 truncate">
                              {technician.categories || 'Kategori belum diatur'}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onSelectTechnician && onSelectTechnician(technician)
                          }
                          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold shrink-0 transition ${
                            isSelected
                              ? 'bg-[#0b1f3a] text-white'
                              : 'bg-white hover:bg-[#0b1f3a] text-[#0b1f3a] hover:text-white border border-slate-300'
                          }`}
                        >
                          {isSelected ? (
                            <>
                              <Check className="h-4 w-4" />
                              Dipilih
                            </>
                          ) : (
                            <>
                              Pesan
                              <ArrowRight className="h-4 w-4" />
                            </>
                          )}
                        </button>
                      </div>

                      <div className="mt-3.5 flex items-center gap-4 text-[15px] text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Star className="h-4 w-4 text-amber-500" />
                          {technician.rating || 'Baru'} ({technician.review_count || 0})
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Wrench className="h-4 w-4 text-slate-400" />
                          {technician.distance_m
                            ? `${(technician.distance_m / 1000).toFixed(1)} km`
                            : 'Sekitar lokasi'}
                        </span>
                      </div>

                      <p className="mt-2 text-[15px] text-slate-600 truncate">
                        {technician.alamat_service || '-'}
                      </p>

                      {isSelected && onCreateOrder && (
                        <form
                          onSubmit={onCreateOrder}
                          className="mt-4 pt-4 border-t border-slate-200 space-y-3.5"
                        >
                          <div className="flex items-center justify-between">
                            <h4 className="text-sm font-bold uppercase tracking-wider text-[#0b1f3a]">
                              Form Pemesanan Service
                            </h4>
                            {onCloseTechnician && (
                              <button
                                type="button"
                                onClick={onCloseTechnician}
                                aria-label="Tutup form pemesanan"
                                className="text-slate-400 hover:text-slate-700"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </div>

                          <div>
                            <label className="block text-sm font-semibold text-slate-700 mb-1">
                              Kategori service
                            </label>
                            <select
                              required
                              value={booking?.category_id || ''}
                              onChange={(e) =>
                                onBookingChange &&
                                onBookingChange({ ...booking, category_id: e.target.value })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[15px] text-slate-800"
                            >
                              <option value="">Pilih kategori</option>
                              {(technician.category_list || []).map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                  {cat.nama_kategori}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-sm font-semibold text-slate-700 mb-1">
                              Alamat lokasi service
                            </label>
                            <input
                              required
                              value={booking?.alamat || ''}
                              onChange={(e) =>
                                onBookingChange &&
                                onBookingChange({ ...booking, alamat: e.target.value })
                              }
                              placeholder="Alamat / patokan lokasi service"
                              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[15px] text-slate-800"
                            />
                          </div>

                          <div>
                            <label className="block text-sm font-semibold text-slate-700 mb-1">
                              Metode service
                            </label>
                            <select
                              value={booking?.metode_service || 'panggilan'}
                              onChange={(e) =>
                                onBookingChange &&
                                onBookingChange({
                                  ...booking,
                                  metode_service: e.target.value,
                                })
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[15px] text-slate-800"
                            >
                              <option value="panggilan">Panggilan ke rumah</option>
                              <option value="datang_ke_tempat_teknisi">
                                Datang ke tempat teknisi
                              </option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-sm font-semibold text-slate-700 mb-1">
                              Deskripsi kerusakan
                            </label>
                            <textarea
                              rows="2"
                              value={booking?.deskripsi_kerusakan || ''}
                              onChange={(e) =>
                                onBookingChange &&
                                onBookingChange({
                                  ...booking,
                                  deskripsi_kerusakan: e.target.value,
                                })
                              }
                              placeholder="Contoh: AC tidak dingin"
                              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[15px] text-slate-800"
                            />
                          </div>

                          <button
                            type="submit"
                            disabled={submittingOrder}
                            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] disabled:opacity-60 text-white text-[15px] font-semibold py-3 px-4 transition"
                          >
                            {submittingOrder
                              ? 'Mengirim...'
                              : 'Kirim permintaan service'}
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </form>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-[15px] text-slate-500">
                Belum ada teknisi yang sesuai dengan kategori yang dipilih.
              </div>
            )}
          </section>
        )}
      </main>

      {/* MODAL 1: CHAT DENGAN TEKNISI */}
      {chatOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden text-slate-800">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                  Chat Pesanan #{chatOrder.id}
                </p>
                <h3 className="text-base font-bold">
                  {chatOrder.nama_teknisi || 'Teknisi'} • {chatOrder.nama_kategori || 'Service'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setChatOrder(null)}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="h-80 overflow-y-auto p-4 bg-slate-50 space-y-3">
              {loadingChat ? (
                <p className="text-sm text-slate-500 text-center py-8">Memuat percakapan...</p>
              ) : messages.length > 0 ? (
                messages.map((msg, idx) => {
                  const isMine =
                    msg.sender_role === 'konsumen' ||
                    (user?.id && msg.sender_id === user.id);
                  return (
                    <div
                      key={msg.id || idx}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm ${
                          isMine
                            ? 'bg-[#0b1f3a] text-white'
                            : 'bg-white border border-slate-200 text-slate-800'
                        }`}
                      >
                        <p className="whitespace-pre-line">{msg.message}</p>
                      </div>
                      <span className="text-[11px] text-slate-400 mt-1 px-1">
                        {isMine ? 'Anda' : chatOrder.nama_teknisi || 'Teknisi'}
                      </span>
                    </div>
                  );
                })
              ) : (
                <p className="text-sm text-slate-500 text-center py-8">
                  Belum ada pesan. Mulai obrolan dengan teknisi.
                </p>
              )}
              <div ref={chatEndRef} />
            </div>

            {chatError && (
              <p className="px-4 py-2 text-xs text-red-600 bg-red-50 border-t border-red-100">
                {chatError}
              </p>
            )}

            <form
              onSubmit={handleSendChat}
              className="p-3.5 bg-white border-t border-slate-200 flex items-center gap-2"
            >
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Tulis pesan untuk teknisi..."
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingChat || !chatText.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] disabled:opacity-50 text-white px-4 py-2.5 text-sm font-semibold transition"
              >
                <Send className="h-4 w-4" />
                Kirim
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: PEMBAYARAN PESANAN */}
      {paymentOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden text-slate-800 max-h-[92vh] overflow-y-auto">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between sticky top-0 z-10">
              <div>
                <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                  Pembayaran Pesanan #{paymentOrder.id}
                </p>
                <h3 className="text-base font-bold">
                  {paymentOrder.nama_teknisi || 'Teknisi'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPaymentOrder(null)}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {loadingPayment ? (
                <p className="text-sm text-slate-500 text-center py-6">Memuat tagihan...</p>
              ) : (
                <>
                  <div className="rounded-xl bg-slate-100 border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Total Tagihan
                      </p>
                      <p className="text-xl font-extrabold text-[#0b1f3a] mt-0.5">
                        Rp {billAmount.toLocaleString('id-ID')}
                      </p>
                    </div>
                    <span className="rounded-full bg-[#0b1f3a] text-white px-3 py-1 text-xs font-semibold">
                      {paymentStatusLabels[currentPayStatus] || 'Belum Dibayar'}
                    </span>
                  </div>

                  {hasNoBill && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center space-y-1">
                      <p className="text-sm font-bold text-[#0b1f3a]">
                        Tidak Ada Tagihan Pembayaran
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Teknisi belum menentukan nominal biaya service untuk pesanan ini. Silakan tunggu tagihan dari teknisi terlebih dahulu.
                      </p>
                    </div>
                  )}

                  {alreadySubmittedOrPaid && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-1.5">
                      <p className="text-sm font-bold text-emerald-800">
                        {currentPayStatus === 'lunas'
                          ? 'Pembayaran Sudah Lunas'
                          : 'Pembayaran Sudah Dikirim'}
                      </p>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {currentPayStatus === 'lunas'
                          ? `Pembayaran sebesar Rp ${billAmount.toLocaleString('id-ID')} telah dikonfirmasi lunas oleh teknisi.`
                          : `Bukti/informasi pembayaran sebesar Rp ${billAmount.toLocaleString('id-ID')} sudah terkirim dan sedang menunggu konfirmasi teknisi.`}
                      </p>
                    </div>
                  )}

                  {paymentData?.proof_url && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-slate-600">
                        Bukti Pembayaran Terunggah ({paymentMethodLabels[paymentData.method] || paymentData.method})
                      </p>
                      <img
                        src={resolveMediaUrl(paymentData.proof_url)}
                        alt="Bukti pembayaran"
                        className="w-full max-h-44 object-contain rounded-xl border border-slate-200 bg-slate-50"
                      />
                    </div>
                  )}

                  {paymentError && (
                    <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl p-3">
                      {paymentError}
                    </p>
                  )}

                  {paymentSuccess && (
                    <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                      {paymentSuccess}
                    </p>
                  )}

                  {canSubmitPaymentForm && (
                    <form onSubmit={handleSubmitPayment} className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                          Metode Pembayaran
                        </label>
                        <select
                          value={payMethod}
                          onChange={(e) => {
                            setPayMethod(e.target.value);
                            setCopiedDestination(false);
                          }}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800"
                        >
                          <option value="transfer_bank">Transfer Bank</option>
                          <option value="qris">QRIS</option>
                          <option value="ewallet">E-Wallet</option>
                          <option value="tunai">Tunai</option>
                        </select>
                      </div>

                      {activeDestination && (
                        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-1">
                          <p className="text-xs font-bold uppercase tracking-wider text-[#0b1f3a]">
                            {activeDestination.title}
                          </p>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <div>
                              <p className="text-base font-extrabold text-slate-900 tracking-wide">
                                {activeDestination.number}
                              </p>
                              <p className="text-xs text-slate-600">
                                {activeDestination.provider} • {activeDestination.holder}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyDestination(activeDestination.number)}
                              className="inline-flex items-center gap-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-[#0b1f3a] shrink-0 transition"
                            >
                              {copiedDestination ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  Tersalin
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Salin
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {payMethod === 'qris' && (
                        <QrisCodeBox
                          orderId={paymentOrder.id}
                          amount={billAmount}
                        />
                      )}

                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                          {payMethod === 'tunai'
                            ? 'Unggah Bukti Pembayaran Tunai'
                            : 'Unggah Bukti Pembayaran'}
                        </label>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setPayProofFile(e.target.files?.[0] || null)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={submittingPayment}
                        className="w-full rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] disabled:opacity-60 text-white py-3 text-sm font-semibold transition"
                      >
                        {submittingPayment ? 'Mengirim...' : 'Kirim Pembayaran'}
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: RATING & ULASAN (BINTANG, KOMENTAR, FOTO, VIDEO) */}
      {reviewOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden text-slate-800 max-h-[92vh] overflow-y-auto">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between sticky top-0 z-10">
              <div>
                <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                  Rating & Ulasan Pesanan #{reviewOrder.id}
                </p>
                <h3 className="text-base font-bold">
                  {reviewOrder.nama_teknisi || 'Teknisi'}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeReviewModal}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitReview} className="p-5 space-y-4">
              {/* Pemilih Rating 1-5 Bintang */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Rating Bintang
                </label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((starValue) => {
                    const active = starValue <= (hoverRating || rating);
                    return (
                      <button
                        key={starValue}
                        type="button"
                        onClick={() => setRating(starValue)}
                        onMouseEnter={() => setHoverRating(starValue)}
                        onMouseLeave={() => setHoverRating(0)}
                        className="p-1 transition transform hover:scale-105"
                        aria-label={`Beri ${starValue} bintang`}
                      >
                        <Star
                          className={`h-8 w-8 ${
                            active
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    );
                  })}
                  <span className="ml-2 text-sm font-bold text-[#0b1f3a]">
                    {rating} / 5
                  </span>
                </div>
              </div>

              {/* Komentar */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Komentar Ulasan
                </label>
                <textarea
                  rows="3"
                  required
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Ceritakan hasil perbaikan, ketepatan waktu, dan pelayanan teknisi..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Unggah Banyak Foto */}
              <div>
                <label className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  <ImagePlus className="h-4 w-4 text-[#0b1f3a]" />
                  Unggah Foto Hasil Service (Bisa Lebih dari 1)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleImagesChange}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
                />
                {imagePreviews.length > 0 && (
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {imagePreviews.map((src, idx) => (
                      <img
                        key={idx}
                        src={src}
                        alt={`Pratinjau ${idx + 1}`}
                        className="h-24 w-full object-cover rounded-xl border border-slate-200"
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Unggah Video */}
              <div>
                <label className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  <Film className="h-4 w-4 text-[#0b1f3a]" />
                  Unggah Video (Opsional)
                </label>
                <input
                  type="file"
                  accept="video/*"
                  onChange={handleVideoChange}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
                />
                {videoPreview && (
                  <video
                    src={videoPreview}
                    controls
                    className="mt-2.5 w-full max-h-48 rounded-xl border border-slate-200 bg-black"
                  />
                )}
              </div>

              {reviewError && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl p-3">
                  {reviewError}
                </p>
              )}

              <button
                type="submit"
                disabled={submittingReview}
                className="w-full rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] disabled:opacity-60 text-white py-3 text-sm font-semibold transition"
              >
                {submittingReview ? 'Mengirim Ulasan...' : 'Kirim Rating & Ulasan'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* POP-UP NOTIFIKASI CHAT BALASAN & TAGIHAN PEMBAYARAN */}
      {incomingNotification && (
        <div className="fixed inset-0 z-[65] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-slate-800">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-blue-500/25 border border-blue-300/30 flex items-center justify-center text-blue-200">
                  {incomingNotification.type === 'payment' ? (
                    <CreditCard className="h-4 w-4" />
                  ) : (
                    <Bell className="h-4 w-4" />
                  )}
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                    Pesanan #{incomingNotification.order?.id}
                  </p>
                  <h3 className="text-base font-bold">
                    {incomingNotification.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIncomingNotification(null)}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  Dari: {incomingNotification.sender}
                </p>
                <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                  {incomingNotification.message}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIncomingNotification(null)}
                  className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 transition"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetOrder = incomingNotification.order;
                    const notifType = incomingNotification.type;
                    setIncomingNotification(null);
                    if (notifType === 'payment') {
                      openPaymentModal(targetOrder);
                    } else {
                      openChatModal(targetOrder);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] text-white px-4 py-2.5 text-sm font-semibold transition"
                >
                  {incomingNotification.type === 'payment' ? (
                    <>
                      <CreditCard className="h-4 w-4" />
                      Buka Pembayaran
                    </>
                  ) : (
                    <>
                      <MessageSquare className="h-4 w-4" />
                      Buka Chat
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POP-UP UCAPAN PEMBAYARAN BERHASIL */}
      {paymentSuccessPopup && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 text-center text-slate-800 space-y-4">
            <div className="mx-auto h-16 w-16 rounded-full bg-emerald-100 border border-emerald-200 flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="h-10 w-10 stroke-[2.5]" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-extrabold text-slate-900">
                Pembayaran Berhasil
              </h3>
              <p className="text-sm font-semibold text-emerald-700">
                Terimakasih pembayaran anda sudah berhasil
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPaymentSuccessPopup(false)}
              className="w-full rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] text-white py-2.5 text-sm font-semibold transition"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}