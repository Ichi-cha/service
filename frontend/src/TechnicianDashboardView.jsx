import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Inbox,
  LogOut,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Plus,
  Send,
  Settings,
  Star,
  Trash2,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { ServiceMap } from './Maps.jsx';

const API_BASE = 'http://localhost:4000';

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

const requestTypeLabels = {
  perubahan_data: 'Perubahan Data',
  pengunduran_diri: 'Pengunduran Diri',
};

const requestStatusLabels = {
  menunggu: 'Menunggu Persetujuan',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
};

function getAuthToken() {
  return (
    localStorage.getItem('service-token') ||
    localStorage.getItem('token') ||
    localStorage.getItem('cekteknisi_token') ||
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

function formatJoinDate(rawDate) {
  if (!rawDate) return 'Terdaftar di CekTeknisi';
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return String(rawDate);
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function extractCustomerCoords(order) {
  if (!order || typeof order !== 'object') return null;

  const latCandidates = [
    order.lat,
    order.lng_lat,
    order.consumer_lat,
    order.pelanggan_lat,
    order.customer_lat,
    order.latitude,
    order.location?.lat,
    order.lokasi?.lat,
  ];
  const lngCandidates = [
    order.lng,
    order.lon,
    order.consumer_lng,
    order.pelanggan_lng,
    order.customer_lng,
    order.longitude,
    order.location?.lng,
    order.lokasi?.lng,
  ];

  const rawLat = latCandidates.find(
    (v) => v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v))
  );
  const rawLng = lngCandidates.find(
    (v) => v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v))
  );

  if (rawLat === undefined || rawLng === undefined) return null;

  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  return { lat, lng };
}

function hasPendingPaymentProof(pay) {
  if (!pay || typeof pay !== 'object') return false;
  if (pay.status === 'lunas') return false;
  return Boolean(
    pay.status === 'menunggu_konfirmasi' ||
      pay.proof_url ||
      (pay.method && pay.status !== 'belum_dibayar')
  );
}

export default function TechnicianDashboardView({
  user,
  profile,
  categories = [],
  allCategories = [],
  selectedCategoryIds = [],
  orders = [],
  areas = [],
  onAcceptOrder,
  onRejectOrder,
  onCompleteOrder,
  onRefreshOrders,
  onSaveArea,
  onDeleteArea,
  onSaveCategories,
  onEditCategories,
  onSaveAccountSettings,
  onSubmitAdminRequest,
  onLogout,
}) {
  const [regionName, setRegionName] = useState('');
  const [radiusKm, setRadiusKm] = useState(10);
  const [points, setPoints] = useState([]);
  const [editingCategories, setEditingCategories] = useState(false);
  const [draftCategoryIds, setDraftCategoryIds] = useState(selectedCategoryIds);
  const [completingOrderId, setCompletingOrderId] = useState(null);
  const [localCompletedIds, setLocalCompletedIds] = useState(() => new Set());
  const [statusBanner, setStatusBanner] = useState('');

  // Sinkronisasi lokal setelah simpan pengaturan akun / kategori
  const [localProfileOverride, setLocalProfileOverride] = useState(null);
  const [localCategoryIdsOverride, setLocalCategoryIdsOverride] = useState(null);

  // Modal Pengaturan Akun Teknisi
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [accountPhone, setAccountPhone] = useState('');
  const [accountAddress, setAccountAddress] = useState('');
  const [accountLat, setAccountLat] = useState('');
  const [accountLng, setAccountLng] = useState('');
  const [accountAvailable, setAccountAvailable] = useState(true);
  const [accountCategoryIds, setAccountCategoryIds] = useState(selectedCategoryIds);
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountError, setAccountError] = useState('');
  const [accountSuccess, setAccountSuccess] = useState('');

  // Modal Pengajuan ke Admin (Perubahan Data / Pengunduran Diri)
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [adminRequestType, setAdminRequestType] = useState('perubahan_data');
  const [adminReason, setAdminReason] = useState('');
  const [adminRequestedChanges, setAdminRequestedChanges] = useState('');
  const [adminEffectiveDate, setAdminEffectiveDate] = useState('');
  const [adminRequests, setAdminRequests] = useState([]);
  const [loadingAdminRequests, setLoadingAdminRequests] = useState(false);
  const [submittingAdminReq, setSubmittingAdminReq] = useState(false);
  const [adminReqError, setAdminReqError] = useState('');
  const [adminReqSuccess, setAdminReqSuccess] = useState('');

  // Modal Lokasi / Titik Patokan Rumah Pelanggan
  const [locationOrder, setLocationOrder] = useState(null);
  const [copiedCoords, setCopiedCoords] = useState(false);

  // Modal Chat Teknisi <-> Konsumen, Notifikasi & Badge Unread
  const [chatOrder, setChatOrder] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chatText, setChatText] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);
  const [sendingChat, setSendingChat] = useState(false);
  const [chatError, setChatError] = useState('');
  const [incomingChatNotification, setIncomingChatNotification] = useState(null);
  const [unreadChatCounts, setUnreadChatCounts] = useState({});
  const seenChatIdsRef = useRef(new Set());
  const initializedOrdersRef = useRef(new Set());
  const chatOrderIdRef = useRef(null);
  const chatEndRef = useRef(null);

  // Bubble Penanda & Notifikasi Bukti Pembayaran Masuk
  const [paymentProofAlerts, setPaymentProofAlerts] = useState({});
  const [incomingPaymentNotification, setIncomingPaymentNotification] = useState(null);
  const seenPaymentSignaturesRef = useRef({});
  const initializedPaymentOrdersRef = useRef(new Set());
  const paymentOrderIdRef = useRef(null);

  // Modal Pembayaran Teknisi & Pop-up Sukses
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [paymentData, setPaymentData] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [loadingPayment, setLoadingPayment] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const [confirmingPayment, setConfirmingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState('');
  const [successPopupTitle, setSuccessPopupTitle] = useState('');
  const [successPopupMessage, setSuccessPopupMessage] = useState('');
  const [confirmSuccessPopup, setConfirmSuccessPopup] = useState(false);

  // Modal Ulasan Pesanan
  const [reviewDetailOrder, setReviewDetailOrder] = useState(null);
  const [orderReviews, setOrderReviews] = useState([]);
  const [loadingReviews, setLoadingReviews] = useState(false);

  const effectiveProfile = {
    ...(profile || {}),
    ...(localProfileOverride || {}),
  };

  const effectiveCategoryIds =
    localCategoryIdsOverride !== null ? localCategoryIdsOverride : selectedCategoryIds;

  const displayedCategories =
    localCategoryIdsOverride !== null && allCategories.length > 0
      ? allCategories.filter((cat) => localCategoryIdsOverride.includes(cat.id))
      : categories;

  useEffect(() => {
    setLocalProfileOverride(null);
  }, [profile]);

  useEffect(() => {
    setLocalCategoryIdsOverride(null);
    setDraftCategoryIds(selectedCategoryIds);
    setAccountCategoryIds(selectedCategoryIds);
  }, [selectedCategoryIds]);

  useEffect(() => {
    setLocalCompletedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set(prev);
      (orders || []).forEach((o) => {
        if (o?.id && o.status === 'selesai') {
          next.delete(o.id);
        }
      });
      return next;
    });
  }, [orders]);

  useEffect(() => {
    chatOrderIdRef.current = chatOrder?.id || null;
  }, [chatOrder?.id]);

  useEffect(() => {
    paymentOrderIdRef.current = paymentOrder?.id || null;
  }, [paymentOrder?.id]);

  useEffect(() => {
    if (!statusBanner) return;
    const timer = setTimeout(() => setStatusBanner(''), 3000);
    return () => clearTimeout(timer);
  }, [statusBanner]);

  const normalizedOrders = (orders || []).map((item) =>
    item && localCompletedIds.has(item.id)
      ? { ...item, status: 'selesai' }
      : item
  );

  const incomingOrders = normalizedOrders.filter((item) => item.status === 'menunggu');
  const activeOrders = normalizedOrders.filter((item) =>
    ['diterima', 'diproses'].includes(item.status)
  );
  const completedOrders = normalizedOrders.filter((item) => item.status === 'selesai');
  const waitingResponseCount = normalizedOrders.filter(
    (item) => item.status === 'menunggu'
  ).length;

  const totalPendingProofCount = Object.values(paymentProofAlerts).filter(Boolean).length;

  const techName = effectiveProfile?.nama || user?.nama || 'Teknisi';
  const techAddress =
    effectiveProfile?.alamat_service || 'Alamat tempat service belum diatur';
  const techPhone =
    effectiveProfile?.no_kontak || user?.no_telepon || 'Nomor kontak belum diatur';
  const joinDateLabel = formatJoinDate(
    effectiveProfile?.tanggal_bergabung ||
      effectiveProfile?.created_at ||
      effectiveProfile?.user_created_at ||
      user?.created_at
  );
  const isTechAvailable =
    effectiveProfile?.is_available !== undefined
      ? Boolean(effectiveProfile.is_available)
      : true;

  const centerLat = Number(effectiveProfile?.lat) || -2.1316;
  const centerLng = Number(effectiveProfile?.lng) || 106.1169;

  const polygonCoords = points.map((pt) =>
    Array.isArray(pt) ? pt : [pt.lng, pt.lat]
  );

  const handleMapPick = (coord) => {
    if (!coord) return;
    if (Array.isArray(coord)) {
      setPoints((prev) => [...prev, coord]);
    } else if (coord.lat != null && coord.lng != null) {
      setPoints((prev) => [...prev, [Number(coord.lng), Number(coord.lat)]]);
    }
  };

  const handleSaveArea = (event) => {
    event.preventDefault();
    if (!regionName.trim() || !onSaveArea) return;
    onSaveArea({
      nama_wilayah: regionName.trim(),
      radius_km: Number(radiusKm) || 10,
      points: polygonCoords,
      coordinates: polygonCoords,
    });
    setRegionName('');
    setPoints([]);
  };

  const handleToggleCategory = (categoryId) => {
    setDraftCategoryIds((prev) =>
      prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId]
    );
  };

  const handleToggleAccountCategory = (categoryId) => {
    setAccountCategoryIds((prev) =>
      prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId]
    );
  };

  const handleOpenCategoryEditor = () => {
    setDraftCategoryIds(effectiveCategoryIds);
    setEditingCategories((prev) => !prev);
    if (onEditCategories) onEditCategories();
  };

  const handleSubmitCategories = async (event) => {
    event.preventDefault();
    if (onSaveCategories) {
      await onSaveCategories(draftCategoryIds);
    } else {
      await fetch(`${API_BASE}/api/technician/account`, {
        method: 'PUT',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ category_ids: draftCategoryIds }),
      });
    }
    setLocalCategoryIdsOverride(draftCategoryIds);
    setEditingCategories(false);
    setStatusBanner('Kategori layanan berhasil disimpan.');
  };

  // --- PENGATURAN AKUN HANDLERS ---
  const openAccountSettingsModal = () => {
    setAccountName(effectiveProfile?.nama || user?.nama || '');
    setAccountPhone(effectiveProfile?.no_kontak || user?.no_telepon || '');
    setAccountAddress(effectiveProfile?.alamat_service || '');
    setAccountLat(
      effectiveProfile?.lat != null ? String(effectiveProfile.lat) : String(centerLat)
    );
    setAccountLng(
      effectiveProfile?.lng != null ? String(effectiveProfile.lng) : String(centerLng)
    );
    setAccountAvailable(
      effectiveProfile?.is_available !== undefined
        ? Boolean(effectiveProfile.is_available)
        : true
    );
    setAccountCategoryIds(effectiveCategoryIds);
    setAccountError('');
    setAccountSuccess('');
    setShowAccountModal(true);
  };

  const handleAccountMapPick = (coord) => {
    if (!coord) return;
    if (Array.isArray(coord)) {
      setAccountLng(Number(coord[0]).toFixed(6));
      setAccountLat(Number(coord[1]).toFixed(6));
    } else if (coord.lat != null && coord.lng != null) {
      setAccountLat(Number(coord.lat).toFixed(6));
      setAccountLng(Number(coord.lng).toFixed(6));
    }
  };

  const handleSaveAccount = async (e) => {
    e.preventDefault();
    setSavingAccount(true);
    setAccountError('');
    setAccountSuccess('');

    const payload = {
      nama: accountName.trim(),
      no_kontak: accountPhone.trim(),
      alamat_service: accountAddress.trim(),
      lat: accountLat !== '' ? Number(accountLat) : null,
      lng: accountLng !== '' ? Number(accountLng) : null,
      is_available: accountAvailable,
      category_ids: accountCategoryIds,
    };

    try {
      let returnedProfile = null;
      if (onSaveAccountSettings) {
        const res = await onSaveAccountSettings(payload);
        returnedProfile = res?.profile || null;
      } else {
        const res = await fetch(`${API_BASE}/api/technician/account`, {
          method: 'PUT',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gagal menyimpan pengaturan akun.');
        }
        returnedProfile = data.profile || null;
        if (onSaveCategories) {
          await onSaveCategories(accountCategoryIds);
        }
      }

      setLocalProfileOverride({
        ...(returnedProfile || {}),
        nama: returnedProfile?.nama || payload.nama,
        no_kontak: returnedProfile?.no_kontak || payload.no_kontak,
        alamat_service: returnedProfile?.alamat_service ?? payload.alamat_service,
        lat: returnedProfile?.lat ?? payload.lat,
        lng: returnedProfile?.lng ?? payload.lng,
        is_available:
          returnedProfile?.is_available !== undefined
            ? returnedProfile.is_available
            : payload.is_available,
      });
      setLocalCategoryIdsOverride(accountCategoryIds);
      setDraftCategoryIds(accountCategoryIds);

      setAccountSuccess('Pengaturan akun dan kategori layanan berhasil disimpan.');
      setStatusBanner('Pengaturan akun teknisi diperbarui.');
    } catch (err) {
      setAccountError(err.message || 'Gagal menyimpan pengaturan akun.');
    } finally {
      setSavingAccount(false);
    }
  };

  // --- AJUKAN KE ADMIN HANDLERS ---
  const fetchAdminRequests = async () => {
    setLoadingAdminRequests(true);
    try {
      const res = await fetch(`${API_BASE}/api/technician/requests`, {
        headers: buildAuthHeaders(),
      });
      if (!res.ok) return;
      const data = await res.json();
      const list = Array.isArray(data.requests)
        ? data.requests
        : Array.isArray(data)
        ? data
        : [];
      setAdminRequests(list);
    } catch {
      // Abaikan jika endpoint belum tersedia di lingkungan lokal
    } finally {
      setLoadingAdminRequests(false);
    }
  };

  const openAdminRequestModal = async () => {
    setAdminRequestType('perubahan_data');
    setAdminReason('');
    setAdminRequestedChanges('');
    setAdminEffectiveDate('');
    setAdminReqError('');
    setAdminReqSuccess('');
    setShowAdminModal(true);
    await fetchAdminRequests();
  };

  const handleSubmitAdminRequest = async (e) => {
    e.preventDefault();
    if (!adminReason.trim()) {
      setAdminReqError('Mohon isi alasan pengajuan terlebih dahulu.');
      return;
    }

    setSubmittingAdminReq(true);
    setAdminReqError('');
    setAdminReqSuccess('');

    const payload = {
      request_type: adminRequestType,
      reason: adminReason.trim(),
      requested_changes: adminRequestedChanges.trim(),
      effective_date: adminEffectiveDate || null,
    };

    try {
      let createdItem = null;
      if (onSubmitAdminRequest) {
        createdItem = await onSubmitAdminRequest(payload);
      } else {
        const res = await fetch(`${API_BASE}/api/technician/requests`, {
          method: 'POST',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gagal mengirim pengajuan ke admin.');
        }
        createdItem = data.request || data;
      }

      setAdminReqSuccess('Pengajuan berhasil dikirim ke admin.');
      setStatusBanner('Pengajuan teknisi terkirim ke admin.');
      setAdminReason('');
      setAdminRequestedChanges('');
      setAdminEffectiveDate('');

      if (createdItem && typeof createdItem === 'object') {
        setAdminRequests((prev) => [createdItem, ...prev]);
      } else {
        await fetchAdminRequests();
      }
    } catch (err) {
      setAdminReqError(err.message || 'Gagal mengirim pengajuan ke admin.');
    } finally {
      setSubmittingAdminReq(false);
    }
  };

  const handleMarkCompleted = async (order) => {
    if (!order?.id) return;
    setCompletingOrderId(order.id);
    try {
      if (onCompleteOrder) {
        await onCompleteOrder(order);
      } else {
        const res = await fetch(`${API_BASE}/api/orders/${order.id}/status`, {
          method: 'PATCH',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ status: 'selesai' }),
        });
        if (!res.ok) {
          throw new Error('Gagal memperbarui status pekerjaan.');
        }
      }
      setLocalCompletedIds((prev) => {
        const next = new Set(prev);
        next.add(order.id);
        return next;
      });
      if (onRefreshOrders) await onRefreshOrders();
      setStatusBanner('Pekerjaan berhasil ditandai selesai.');
    } catch (err) {
      console.error(err);
    } finally {
      setCompletingOrderId(null);
    }
  };

  const openLocationModal = (order) => {
    setCopiedCoords(false);
    setLocationOrder(order);
  };

  const handleCopyCoords = async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCoords(true);
      setTimeout(() => setCopiedCoords(false), 1800);
    } catch {
      setCopiedCoords(false);
    }
  };

  const isCustomerMessage = (msg) =>
    msg.sender_role === 'konsumen' ||
    msg.sender_role === 'pelanggan' ||
    msg.sender_role === 'consumer' ||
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
      list.forEach((m, idx) => {
        const key = m.id != null ? `${orderId}-id-${m.id}` : `${orderId}-idx-${idx}`;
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
    setIncomingChatNotification(null);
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

  // --- POLLING NOTIFIKASI BALASAN CHAT & HITUNG UNREAD BADGE ---
  useEffect(() => {
    const watchOrders = (orders || []).filter(
      (o) => o && o.id && o.status !== 'dibatalkan'
    );
    if (watchOrders.length === 0) return;

    let cancelled = false;

    const checkIncomingReplies = async () => {
      for (const order of watchOrders) {
        if (cancelled) return;
        try {
          const msgRes = await fetch(`${API_BASE}/api/orders/${order.id}/messages`, {
            headers: buildAuthHeaders(),
          });
          if (!msgRes.ok) continue;
          const msgData = await msgRes.json();
          const list = Array.isArray(msgData.messages)
            ? msgData.messages
            : Array.isArray(msgData)
            ? msgData
            : [];

          const isFirstFetchForOrder = !initializedOrdersRef.current.has(order.id);

          if (isFirstFetchForOrder) {
            initializedOrdersRef.current.add(order.id);
            list.forEach((m, idx) => {
              const key = m.id != null ? `${order.id}-id-${m.id}` : `${order.id}-idx-${idx}`;
              seenChatIdsRef.current.add(key);
            });

            let trailingUnreplied = 0;
            for (let i = list.length - 1; i >= 0; i -= 1) {
              if (isCustomerMessage(list[i])) {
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
            continue;
          }

          let newlyArrivedCustomerCount = 0;
          let latestCustomerMsg = null;

          list.forEach((m, idx) => {
            const key = m.id != null ? `${order.id}-id-${m.id}` : `${order.id}-idx-${idx}`;
            const alreadySeen = seenChatIdsRef.current.has(key);
            seenChatIdsRef.current.add(key);

            if (!alreadySeen) {
              if (isCustomerMessage(m)) {
                newlyArrivedCustomerCount += 1;
                latestCustomerMsg = m;
              } else {
                clearUnreadForOrder(order.id);
              }
            }
          });

          if (
            newlyArrivedCustomerCount > 0 &&
            chatOrderIdRef.current !== order.id
          ) {
            setUnreadChatCounts((prev) => ({
              ...prev,
              [order.id]: (prev[order.id] || 0) + newlyArrivedCustomerCount,
            }));

            setIncomingChatNotification({
              order,
              sender:
                order.nama_konsumen || order.consumer_name || 'Pelanggan',
              message:
                latestCustomerMsg?.message ||
                'Pelanggan mengirimkan pesan balasan baru.',
            });
          }
        } catch {
          // Abaikan error jaringan sementara saat polling
        }
      }
    };

    checkIncomingReplies();
    const timer = setInterval(checkIncomingReplies, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [orders, user?.id]);

  // --- POLLING BUKTI PEMBAYARAN MASUK DARI PELANGGAN (BUBBLE PENANDA) ---
  useEffect(() => {
    const watchOrders = (orders || []).filter(
      (o) => o && o.id && o.status !== 'dibatalkan'
    );
    if (watchOrders.length === 0) return;

    let cancelled = false;

    const checkIncomingPaymentProofs = async () => {
      for (const order of watchOrders) {
        if (cancelled) return;
        try {
          const payRes = await fetch(`${API_BASE}/api/orders/${order.id}/payment`, {
            headers: buildAuthHeaders(),
          });
          if (!payRes.ok) continue;
          const payJson = await payRes.json();
          const pay = payJson.payment || payJson;
          const pendingProof = hasPendingPaymentProof(pay);
          const signature = `${pay?.status || ''}|${pay?.method || ''}|${pay?.proof_url || ''}`;

          setPaymentProofAlerts((prev) => {
            if (Boolean(prev[order.id]) === pendingProof) return prev;
            const next = { ...prev };
            if (pendingProof) {
              next[order.id] = true;
            } else {
              delete next[order.id];
            }
            return next;
          });

          const isFirstCheck = !initializedPaymentOrdersRef.current.has(order.id);
          const prevSig = seenPaymentSignaturesRef.current[order.id];
          seenPaymentSignaturesRef.current[order.id] = signature;
          initializedPaymentOrdersRef.current.add(order.id);

          if (
            !isFirstCheck &&
            prevSig !== signature &&
            pendingProof &&
            paymentOrderIdRef.current !== order.id
          ) {
            setIncomingPaymentNotification({
              order,
              sender: order.nama_konsumen || order.consumer_name || 'Pelanggan',
              methodLabel: pay?.method
                ? paymentMethodLabels[pay.method] || pay.method
                : 'Pembayaran',
              amount: Number(pay?.amount || 0),
              hasProofImage: Boolean(pay?.proof_url),
            });
          }
        } catch {
          // Abaikan error jaringan sementara saat polling pembayaran
        }
      }
    };

    checkIncomingPaymentProofs();
    const timer = setInterval(checkIncomingPaymentProofs, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [orders]);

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
    setIncomingPaymentNotification(null);
    setConfirmSuccessPopup(false);
    setPaymentOrder(order);
    setPaymentData(null);
    setPayAmount('');
    setPaymentError('');
    setPaymentSuccess('');
    setLoadingPayment(true);
    try {
      const res = await fetch(`${API_BASE}/api/orders/${order.id}/payment`, {
        headers: buildAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memuat data pembayaran.');
      const pay = data.payment || data;
      setPaymentData(pay);
      setPayAmount(pay?.amount != null ? String(pay.amount) : '0');
    } catch (err) {
      setPaymentError(err.message || 'Gagal memuat data pembayaran.');
    } finally {
      setLoadingPayment(false);
    }
  };

  const handleSavePaymentBill = async (e) => {
    e.preventDefault();
    if (!paymentOrder?.id) return;
    setSavingPayment(true);
    setPaymentError('');
    setPaymentSuccess('');
    try {
      const payload = {
        amount: Number(payAmount) || 0,
      };
      if (paymentData?.method) {
        payload.method = paymentData.method;
      }
      const res = await fetch(`${API_BASE}/api/orders/${paymentOrder.id}/payment`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan tagihan.');
      const updated = data.payment || data;
      setPaymentData(updated);
      setPaymentSuccess('Nominal tagihan berhasil diperbarui.');
      setSuccessPopupTitle('Tagihan Berhasil Disimpan');
      setSuccessPopupMessage('Nominal tagihan berhasil dikirim ke pelanggan.');
      setPaymentOrder(null);
      setConfirmSuccessPopup(true);
      if (onRefreshOrders) await onRefreshOrders();
    } catch (err) {
      setPaymentError(err.message || 'Gagal menyimpan tagihan.');
    } finally {
      setSavingPayment(false);
    }
  };

  const handleConfirmPayment = async () => {
    if (!paymentOrder?.id) return;
    setConfirmingPayment(true);
    setPaymentError('');
    setPaymentSuccess('');
    try {
      const res = await fetch(
        `${API_BASE}/api/orders/${paymentOrder.id}/payment/confirm`,
        {
          method: 'PATCH',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengonfirmasi pembayaran.');
      const updated = data.payment || data;
      setPaymentData(updated);
      setPaymentProofAlerts((prev) => {
        const next = { ...prev };
        delete next[paymentOrder.id];
        return next;
      });
      setPaymentSuccess('Konfirmasi pembayaran sudah dilakukan.');
      setSuccessPopupTitle('Konfirmasi Pembayaran Berhasil');
      setSuccessPopupMessage('Konfirmasi pembayaran sudah dilakukan.');
      setPaymentOrder(null);
      setConfirmSuccessPopup(true);
      if (onRefreshOrders) await onRefreshOrders();
    } catch (err) {
      setPaymentError(err.message || 'Gagal mengonfirmasi pembayaran.');
    } finally {
      setConfirmingPayment(false);
    }
  };

  // --- REVIEW VIEW HANDLER ---
  const openReviewDetailModal = async (order) => {
    setReviewDetailOrder(order);
    setOrderReviews([]);
    setLoadingReviews(true);
    try {
      const res = await fetch(`${API_BASE}/api/orders/${order.id}/reviews`, {
        headers: buildAuthHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        const list = Array.isArray(data.reviews)
          ? data.reviews
          : Array.isArray(data)
          ? data
          : data.review
          ? [data.review]
          : [];
        setOrderReviews(list);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingReviews(false);
    }
  };

  const renderOrderActions = (order) => {
    const unreadCount = unreadChatCounts[order.id] || 0;
    const hasNewPaymentProof = Boolean(paymentProofAlerts[order.id]);
    const isCompleting = completingOrderId === order.id;

    return (
      <div className="flex items-center gap-2 flex-wrap shrink-0">
        {order.status === 'menunggu' && (
          <>
            <button
              type="button"
              onClick={() => onAcceptOrder && onAcceptOrder(order)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] text-white text-xs font-semibold px-3 py-2 transition"
            >
              <Check className="h-3.5 w-3.5" />
              Terima
            </button>
            <button
              type="button"
              onClick={() => onRejectOrder && onRejectOrder(order)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold px-3 py-2 transition"
            >
              <X className="h-3.5 w-3.5" />
              Tolak
            </button>
          </>
        )}

        {['diterima', 'diproses'].includes(order.status) && (
          <button
            type="button"
            disabled={isCompleting}
            onClick={() => handleMarkCompleted(order)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold px-3 py-2 transition"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {isCompleting ? 'Menandai...' : 'Tandai pekerjaan selesai'}
          </button>
        )}

        <button
          type="button"
          onClick={() => openLocationModal(order)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#0b1f3a] text-xs font-semibold px-3 py-2 transition"
        >
          <Navigation className="h-3.5 w-3.5 text-blue-700" />
          Lokasi
        </button>

        {order.status !== 'dibatalkan' && (
          <>
            <button
              type="button"
              onClick={() => openChatModal(order)}
              className="relative inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-[#0b1f3a] text-xs font-semibold px-3 py-2 transition"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Chat
              {unreadCount > 0 && (
                <span
                  aria-label={`${unreadCount} pesan belum dibalas`}
                  className="ml-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-none text-white shadow-sm"
                >
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => openPaymentModal(order)}
              className="relative inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-[#0b1f3a] text-xs font-semibold px-3 py-2 transition"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Bayar
              {hasNewPaymentProof && (
                <span
                  title="Bukti pembayaran pelanggan masuk"
                  aria-label="1 bukti pembayaran masuk"
                  className="ml-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-none text-white shadow-sm"
                >
                  1
                </span>
              )}
            </button>
          </>
        )}

        {order.status === 'selesai' && (
          <button
            type="button"
            onClick={() => openReviewDetailModal(order)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold px-3 py-2 transition"
          >
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
            Ulasan
          </button>
        )}
      </div>
    );
  };

  const hasCustomerPaymentNotice = Boolean(
    paymentData?.proof_url ||
      paymentData?.status === 'menunggu_konfirmasi' ||
      paymentData?.status === 'lunas' ||
      paymentData?.method
  );

  const selectedCustomerCoords = extractCustomerCoords(locationOrder);
  const mapsExternalUrl = selectedCustomerCoords
    ? `https://www.google.com/maps?q=${selectedCustomerCoords.lat},${selectedCustomerCoords.lng}`
    : locationOrder?.alamat
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        locationOrder.alamat
      )}`
    : '';

  const accountMapPos = {
    lat: Number.isFinite(Number(accountLat)) && accountLat !== '' ? Number(accountLat) : centerLat,
    lng: Number.isFinite(Number(accountLng)) && accountLng !== '' ? Number(accountLng) : centerLng,
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-slate-100 text-slate-800">
      {statusBanner && (
        <div className="fixed top-4 right-4 z-[70] rounded-xl bg-emerald-700 text-white px-4 py-2.5 text-xs font-semibold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {/* 1/4 BAGIAN KIRI: Profil Teknisi */}
      <aside className="relative lg:col-span-3 overflow-hidden bg-[#0b1f3a] text-white p-6 sm:p-8 flex flex-col justify-between">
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
          <div className="flex items-center gap-3.5">
            <div className="h-14 w-14 rounded-2xl bg-blue-500/20 border border-blue-300/30 flex items-center justify-center text-xl font-bold text-blue-100 shrink-0">
              {techName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-block rounded-full bg-blue-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-200">
                  Profil Teknisi
                </span>
                <span
                  className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    isTechAvailable
                      ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-300/30'
                      : 'bg-amber-400/20 text-amber-200 border border-amber-300/30'
                  }`}
                >
                  {isTechAvailable ? 'Aktif' : 'Istirahat'}
                </span>
              </div>
              <h2 className="mt-1 text-lg font-bold text-white truncate">
                {techName}
              </h2>
            </div>
          </div>

          <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-3.5 text-sm">
            <div className="flex items-start gap-2.5">
              <User className="h-4 w-4 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] uppercase tracking-wider text-blue-200/70">
                  Nama Teknisi
                </p>
                <p className="font-medium text-white">{techName}</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <MapPin className="h-4 w-4 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] uppercase tracking-wider text-blue-200/70">
                  Alamat
                </p>
                <p className="text-blue-50/90 leading-relaxed">{techAddress}</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Phone className="h-4 w-4 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] uppercase tracking-wider text-blue-200/70">
                  Nomor HP
                </p>
                <p className="font-medium text-blue-50">{techPhone}</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Calendar className="h-4 w-4 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] uppercase tracking-wider text-blue-200/70">
                  Tanggal Bergabung
                </p>
                <p className="font-medium text-blue-50">{joinDateLabel}</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white/5 border border-white/10 p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-blue-300" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-blue-100">
                  Kategori Layanan
                </h3>
              </div>
              <button
                type="button"
                onClick={handleOpenCategoryEditor}
                className="text-xs font-semibold text-blue-200 hover:text-white underline underline-offset-2"
              >
                {editingCategories ? 'Tutup' : 'Atur'}
              </button>
            </div>

            {displayedCategories.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {displayedCategories.map((cat, idx) => {
                  const label =
                    typeof cat === 'string'
                      ? cat
                      : cat?.nama_kategori || cat?.name || `Kategori ${idx + 1}`;
                  return (
                    <span
                      key={cat?.id || label}
                      className="rounded-lg bg-blue-500/20 border border-blue-300/25 px-2.5 py-1 text-xs font-medium text-blue-100"
                    >
                      {label}
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-blue-200/75">
                Belum ada kategori layanan terdaftar.
              </p>
            )}

            {editingCategories && (
              <form
                onSubmit={handleSubmitCategories}
                className="mt-3.5 pt-3.5 border-t border-white/10 space-y-3"
              >
                <p className="text-[11px] text-blue-100/85">
                  Pilih kategori keahlian yang Anda layani:
                </p>
                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
                  {allCategories.map((cat) => {
                    const active = draftCategoryIds.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleToggleCategory(cat.id)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium border transition ${
                          active
                            ? 'bg-blue-400 text-[#0b1f3a] border-blue-300 font-semibold'
                            : 'bg-white/5 text-blue-100 border-white/15 hover:bg-white/10'
                        }`}
                      >
                        {cat.nama_kategori}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-blue-500 hover:bg-blue-400 text-[#0b1f3a] font-bold text-xs py-2 px-3 transition"
                >
                  Simpan Kategori Layanan
                </button>
              </form>
            )}
          </div>

          {/* OPSI TAMBAHAN TEKNISI: PENGATURAN AKUN & AJUKAN KE ADMIN */}
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-200/80 px-1">
              Opsi Akun & Administrasi
            </p>
            <button
              type="button"
              onClick={openAccountSettingsModal}
              className="w-full flex items-center justify-between rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-white transition"
            >
              <span className="inline-flex items-center gap-2">
                <Settings className="h-3.5 w-3.5 text-blue-300" />
                Pengaturan Akun
              </span>
              <span className="text-[10px] text-blue-200/80">Profil & Kategori</span>
            </button>

            <button
              type="button"
              onClick={openAdminRequestModal}
              className="w-full flex items-center justify-between rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-white transition"
            >
              <span className="inline-flex items-center gap-2">
                <FileText className="h-3.5 w-3.5 text-blue-300" />
                Ajukan ke Admin
              </span>
              <span className="text-[10px] text-blue-200/80">Data / Mundur</span>
            </button>
          </div>
        </div>

        <div className="relative z-10 pt-5 mt-6 border-t border-white/10 flex items-center justify-between gap-3">
          <span className="text-xs text-blue-200/70">CekTeknisi • Panel Teknisi</span>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          )}
        </div>
      </aside>

      {/* 3/4 BAGIAN KANAN: Kotak Masuk + Area Layanan */}
      <main className="lg:col-span-9 p-5 sm:p-7 lg:p-8 bg-slate-100">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* KOTAK MASUK */}
          <section className="xl:col-span-7 space-y-5">
            <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm">
              <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-[#0b1f3a] text-white flex items-center justify-center">
                    <Inbox className="h-4 w-4" />
                  </div>
                  <div>
                    <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
                      KOTAK MASUK
                    </h1>
                    <p className="text-xs text-slate-500">
                      Kelola permintaan masuk, pesanan berjalan, chat, pembayaran & ulasan
                    </p>
                  </div>
                </div>

                {totalPendingProofCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white shadow-sm">
                    <CreditCard className="h-3.5 w-3.5" />
                    {totalPendingProofCount} Bukti Pembayaran Masuk
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="rounded-xl bg-slate-50 border border-slate-200/90 p-4">
                  <p className="text-xs font-semibold text-slate-500">
                    Permintaan service
                  </p>
                  <p className="mt-1.5 text-2xl font-extrabold text-[#0b1f3a]">
                    {incomingOrders.length}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200/90 p-4">
                  <p className="text-xs font-semibold text-slate-500">
                    Pesanan aktif
                  </p>
                  <p className="mt-1.5 text-2xl font-extrabold text-blue-700">
                    {activeOrders.length}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200/90 p-4">
                  <p className="text-xs font-semibold text-slate-500">
                    Selesai
                  </p>
                  <p className="mt-1.5 text-2xl font-extrabold text-slate-800">
                    {completedOrders.length}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800">
                  Permintaan Service & Menunggu Respons
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-xs font-semibold text-[#0b1f3a]">
                  <Clock className="h-3.5 w-3.5" />
                  {waitingResponseCount} menunggu
                </span>
              </div>

              {incomingOrders.length > 0 ? (
                <div className="space-y-3">
                  {incomingOrders.map((order) => (
                    <div
                      key={order.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-slate-900">
                            {order.nama_konsumen || order.consumer_name || 'Konsumen'}
                          </span>
                          <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-[#0b1f3a]">
                            {order.nama_kategori || order.category_name || 'Service'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          {order.deskripsi_kerusakan || 'Keluhan perangkat elektronik'}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {order.alamat || '-'}
                        </p>
                      </div>

                      {renderOrderActions(order)}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  Belum ada permintaan service baru yang menunggu respons.
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 mb-3.5">
                Pesanan Aktif
              </h2>

              {activeOrders.length > 0 ? (
                <div className="space-y-3">
                  {activeOrders.map((order) => (
                    <div
                      key={order.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {order.nama_konsumen || order.consumer_name || 'Konsumen'} •{' '}
                            <span className="text-blue-700">
                              {order.nama_kategori || order.category_name || 'Service'}
                            </span>
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {order.alamat || order.deskripsi_kerusakan || '-'}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#0b1f3a]/10 px-3 py-1 text-xs font-semibold text-[#0b1f3a] capitalize">
                          {order.status}
                        </span>
                      </div>
                      {renderOrderActions(order)}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Tidak ada pesanan aktif saat ini.
                </p>
              )}
            </div>

            {completedOrders.length > 0 && (
              <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 mb-3.5">
                  Pesanan Selesai & Ulasan
                </h2>
                <div className="space-y-3">
                  {completedOrders.map((order) => (
                    <div
                      key={order.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {order.nama_konsumen || order.consumer_name || 'Konsumen'} •{' '}
                          <span className="text-blue-700">
                            {order.nama_kategori || order.category_name || 'Service'}
                          </span>
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {order.alamat || order.deskripsi_kerusakan || '-'}
                        </p>
                      </div>
                      {renderOrderActions(order)}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* AREA LAYANAN */}
          <section className="xl:col-span-5 rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                Jangkauan Layanan
              </p>
              <h2 className="text-lg font-bold text-slate-900">Area layanan</h2>
              <p className="mt-1 text-xs text-slate-500">
                Klik pada peta untuk menandai titik batas area (minimal 3 titik) atau atur radius layanan.
              </p>
            </div>

            <div className="relative overflow-hidden rounded-xl border border-slate-200">
              <ServiceMap
                position={{ lat: centerLat, lng: centerLng }}
                areas={areas}
                polygonPoints={polygonCoords}
                onPick={handleMapPick}
                className="h-60 w-full"
              />
              <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-[400] rounded-lg bg-white/95 border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-sm">
                {points.length} titik ditandai
              </div>
            </div>

            <form onSubmit={handleSaveArea} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama wilayah
                  </label>
                  <input
                    type="text"
                    value={regionName}
                    onChange={(e) => setRegionName(e.target.value)}
                    placeholder="Contoh: Pangkalpinang Kota"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Radius (km)
                  </label>
                  <input
                    type="number"
                    min="0.1"
                    max="500"
                    step="0.1"
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPoints([])}
                  className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition"
                >
                  Hapus titik
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] px-4 py-2 text-xs font-semibold text-white transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Simpan area
                </button>
              </div>
            </form>

            {areas.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                {areas.map((area) => (
                  <div
                    key={area.id || area.nama_wilayah}
                    className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">
                        {area.nama_wilayah}
                      </span>{' '}
                      <span className="text-slate-500">
                        - radius {area.radius_km} km
                      </span>
                    </div>
                    {onDeleteArea && (
                      <button
                        type="button"
                        onClick={() => onDeleteArea(area)}
                        aria-label="Hapus area"
                        className="text-slate-400 hover:text-red-600 transition"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* MODAL PENGATURAN AKUN TEKNISI */}
      {showAccountModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden text-slate-800 max-h-[92vh] overflow-y-auto">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between sticky top-0 z-10">
              <div>
                <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                  Profil & Keahlian
                </p>
                <h3 className="text-base font-bold">Pengaturan Akun Teknisi</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAccountModal(false)}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAccount} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Nama Teknisi
                  </label>
                  <input
                    type="text"
                    required
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Nomor HP
                  </label>
                  <input
                    type="text"
                    required
                    value={accountPhone}
                    onChange={(e) => setAccountPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Alamat Lokasi Service
                </label>
                <textarea
                  rows={2}
                  required
                  value={accountAddress}
                  onChange={(e) => setAccountAddress(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Titik Lokasi Base / Bengkel (Klik Peta)
                  </label>
                  <span className="text-[11px] font-semibold text-[#0b1f3a]">
                    {accountLat || centerLat}, {accountLng || centerLng}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={accountLat}
                    onChange={(e) => setAccountLat(e.target.value)}
                    placeholder="Latitude"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800"
                  />
                  <input
                    type="text"
                    value={accountLng}
                    onChange={(e) => setAccountLng(e.target.value)}
                    placeholder="Longitude"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800"
                  />
                </div>
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <ServiceMap
                    position={accountMapPos}
                    areas={areas}
                    onPick={handleAccountMapPick}
                    className="h-44 w-full"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Tambah / Kurangi Kategori Layanan
                </label>
                <div className="flex flex-wrap gap-2">
                  {allCategories.map((cat) => {
                    const active = accountCategoryIds.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleToggleAccountCategory(cat.id)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition ${
                          active
                            ? 'bg-[#0b1f3a] text-white border-[#0b1f3a]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {cat.nama_kategori}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    Status Ketersediaan Menerima Pesanan
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {accountAvailable
                      ? 'Akun aktif dan tampil untuk menerima permintaan service.'
                      : 'Akun ditandai istirahat / sementara tidak menerima pesanan baru.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAccountAvailable((prev) => !prev)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    accountAvailable
                      ? 'bg-emerald-700 text-white'
                      : 'bg-amber-100 text-amber-900 border border-amber-300'
                  }`}
                >
                  {accountAvailable ? 'Aktif' : 'Istirahat'}
                </button>
              </div>

              {accountError && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl p-3">
                  {accountError}
                </p>
              )}

              {accountSuccess && (
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  {accountSuccess}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAccountModal(false)}
                  className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 transition"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={savingAccount}
                  className="rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] disabled:opacity-60 text-white px-5 py-2.5 text-xs font-semibold transition"
                >
                  {savingAccount ? 'Menyimpan...' : 'Simpan Pengaturan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL AJUKAN KE ADMIN (PERUBAHAN DATA / PENGUNDURAN DIRI) */}
      {showAdminModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden text-slate-800 max-h-[92vh] overflow-y-auto">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between sticky top-0 z-10">
              <div>
                <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                  Administrasi Teknisi
                </p>
                <h3 className="text-base font-bold">
                  Ajukan Perubahan Data / Pengunduran Diri ke Admin
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAdminModal(false)}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <form onSubmit={handleSubmitAdminRequest} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Jenis Pengajuan
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setAdminRequestType('perubahan_data')}
                      className={`rounded-xl py-2.5 px-3 text-xs font-bold border transition ${
                        adminRequestType === 'perubahan_data'
                          ? 'bg-[#0b1f3a] text-white border-[#0b1f3a]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Perubahan Data
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdminRequestType('pengunduran_diri')}
                      className={`rounded-xl py-2.5 px-3 text-xs font-bold border transition ${
                        adminRequestType === 'pengunduran_diri'
                          ? 'bg-red-700 text-white border-red-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Pengunduran Diri
                    </button>
                  </div>
                </div>

                {adminRequestType === 'perubahan_data' ? (
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Detail Data yang Ingin Diubah
                    </label>
                    <textarea
                      rows={2}
                      value={adminRequestedChanges}
                      onChange={(e) => setAdminRequestedChanges(e.target.value)}
                      placeholder="Contoh: Perubahan nama akun resmi, nomor kontak terdaftar, atau verifikasi alamat baru."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Tanggal Efektif Pengunduran Diri
                    </label>
                    <input
                      type="date"
                      value={adminEffectiveDate}
                      onChange={(e) => setAdminEffectiveDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Alasan Pengajuan
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={adminReason}
                    onChange={(e) => setAdminReason(e.target.value)}
                    placeholder={
                      adminRequestType === 'pengunduran_diri'
                        ? 'Tuliskan alasan pengunduran diri Anda secara jelas...'
                        : 'Tuliskan alasan pengajuan perubahan data...'
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-800 focus:border-[#0b1f3a] focus:bg-white focus:outline-none"
                  />
                </div>

                {adminReqError && (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl p-3">
                    {adminReqError}
                  </p>
                )}

                {adminReqSuccess && (
                  <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                    {adminReqSuccess}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAdminModal(false)}
                    className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 transition"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={submittingAdminReq}
                    className="rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] disabled:opacity-60 text-white px-5 py-2.5 text-xs font-semibold transition"
                  >
                    {submittingAdminReq ? 'Mengirim...' : 'Kirim Pengajuan'}
                  </button>
                </div>
              </form>

              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Riwayat Pengajuan ke Admin
                </h4>
                {loadingAdminRequests ? (
                  <p className="text-xs text-slate-500">Memuat riwayat pengajuan...</p>
                ) : adminRequests.length > 0 ? (
                  <div className="space-y-2">
                    {adminRequests.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">
                            {requestTypeLabels[item.request_type] || item.request_type || 'Pengajuan'}
                          </span>
                          <span className="rounded-full bg-blue-100 text-[#0b1f3a] px-2.5 py-0.5 text-[11px] font-semibold">
                            {requestStatusLabels[item.status] || item.status || 'Menunggu'}
                          </span>
                        </div>
                        {item.requested_changes && (
                          <p className="text-slate-600">
                            Detail: {item.requested_changes}
                          </p>
                        )}
                        {item.effective_date && (
                          <p className="text-slate-600">
                            Tanggal Efektif: {formatJoinDate(item.effective_date)}
                          </p>
                        )}
                        <p className="text-slate-700">{item.reason}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Belum ada riwayat pengajuan ke admin.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 0: LOKASI / TITIK PATOKAN RUMAH PELANGGAN */}
      {locationOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden text-slate-800 max-h-[92vh] overflow-y-auto">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between sticky top-0 z-10">
              <div>
                <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                  Titik Patokan Pesanan #{locationOrder.id}
                </p>
                <h3 className="text-base font-bold">
                  Lokasi {locationOrder.nama_konsumen || locationOrder.consumer_name || 'Pelanggan'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLocationOrder(null)}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-sm">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Alamat Pelanggan
                  </p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {locationOrder.alamat || 'Alamat belum tercatat'}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Koordinat Patokan Rumah
                    </p>
                    {selectedCustomerCoords ? (
                      <p className="text-xs font-bold text-[#0b1f3a] mt-0.5">
                        {selectedCustomerCoords.lat.toFixed(6)}, {selectedCustomerCoords.lng.toFixed(6)}
                      </p>
                    ) : (
                      <p className="text-xs text-amber-700 mt-0.5">
                        Koordinat lat/lng belum dikirim pada data pesanan; peta menampilkan alamat/lokasi acuan.
                      </p>
                    )}
                  </div>

                  {selectedCustomerCoords && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyCoords(
                          `${selectedCustomerCoords.lat.toFixed(6)}, ${selectedCustomerCoords.lng.toFixed(6)}`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 px-3 py-1.5 text-xs font-semibold text-[#0b1f3a] shrink-0 transition"
                    >
                      {copiedCoords ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Tersalin
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Salin Koordinat
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200">
                <ServiceMap
                  position={
                    selectedCustomerCoords || { lat: centerLat, lng: centerLng }
                  }
                  areas={areas}
                  className="h-64 w-full"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setLocationOrder(null)}
                  className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 transition"
                >
                  Tutup
                </button>
                {mapsExternalUrl && (
                  <a
                    href={mapsExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: '#ffffff' }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] !text-white px-4 py-2.5 text-xs font-semibold transition"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-white shrink-0" />
                    <span>Buka di Google Maps</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: CHAT TEKNISI <-> KONSUMEN */}
      {chatOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden text-slate-800">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                  Chat Pesanan #{chatOrder.id}
                </p>
                <h3 className="text-base font-bold">
                  {chatOrder.nama_konsumen || chatOrder.consumer_name || 'Konsumen'}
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
                    msg.sender_role === 'teknisi' ||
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
                        {isMine
                          ? 'Anda (Teknisi)'
                          : chatOrder.nama_konsumen || 'Konsumen'}
                      </span>
                    </div>
                  );
                })
              ) : (
                <p className="text-sm text-slate-500 text-center py-8">
                  Belum ada pesan. Mulai obrolan dengan konsumen.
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
                placeholder="Balas pesan konsumen..."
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

      {/* POP-UP NOTIFIKASI BALASAN CHAT DARI PELANGGAN */}
      {incomingChatNotification && (
        <div className="fixed inset-0 z-[65] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-slate-800">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-blue-500/25 border border-blue-300/30 flex items-center justify-center text-blue-200">
                  <Bell className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                    Pesanan #{incomingChatNotification.order?.id}
                  </p>
                  <h3 className="text-base font-bold">
                    Chat Balasan Baru
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIncomingChatNotification(null)}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  Dari: {incomingChatNotification.sender}
                </p>
                <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                  {incomingChatNotification.message}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIncomingChatNotification(null)}
                  className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 transition"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetOrder = incomingChatNotification.order;
                    setIncomingChatNotification(null);
                    openChatModal(targetOrder);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] text-white px-4 py-2.5 text-sm font-semibold transition"
                >
                  <MessageSquare className="h-4 w-4" />
                  Buka Chat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POP-UP NOTIFIKASI BUKTI PEMBAYARAN MASUK DARI PELANGGAN */}
      {incomingPaymentNotification && (
        <div className="fixed inset-0 z-[66] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-slate-800">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-red-500/25 border border-red-300/40 flex items-center justify-center text-red-200">
                  <CreditCard className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                    Pesanan #{incomingPaymentNotification.order?.id}
                  </p>
                  <h3 className="text-base font-bold">
                    Bukti Pembayaran Masuk
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIncomingPaymentNotification(null)}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-red-50/70 border border-red-200 p-4 space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-red-700">
                  Dari: {incomingPaymentNotification.sender}
                </p>
                <p className="text-sm text-slate-800 leading-relaxed">
                  Pelanggan telah mengirimkan konfirmasi pembayaran via{' '}
                  <span className="font-bold">{incomingPaymentNotification.methodLabel}</span>
                  {incomingPaymentNotification.amount > 0
                    ? ` sebesar Rp ${incomingPaymentNotification.amount.toLocaleString('id-ID')}`
                    : ''}
                  .
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIncomingPaymentNotification(null)}
                  className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 transition"
                >
                  Nanti
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetOrder = incomingPaymentNotification.order;
                    setIncomingPaymentNotification(null);
                    openPaymentModal(targetOrder);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] text-white px-4 py-2.5 text-sm font-semibold transition"
                >
                  <CreditCard className="h-4 w-4" />
                  Cek & Konfirmasi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: KELOLA TAGIHAN, PEMBERITAHUAN BUKTI & KONFIRMASI PEMBAYARAN */}
      {paymentOrder && !confirmSuccessPopup && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden text-slate-800 max-h-[92vh] overflow-y-auto">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between sticky top-0 z-10">
              <div>
                <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                  Pembayaran Pesanan #{paymentOrder.id}
                </p>
                <h3 className="text-base font-bold">
                  {paymentOrder.nama_konsumen || paymentOrder.consumer_name || 'Konsumen'}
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
                <p className="text-sm text-slate-500 text-center py-6">Memuat pembayaran...</p>
              ) : (
                <>
                  <div className="rounded-xl bg-slate-100 border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Tagihan Saat Ini
                      </p>
                      <p className="text-xl font-extrabold text-[#0b1f3a] mt-0.5">
                        Rp {Number(paymentData?.amount || 0).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <span className="rounded-full bg-[#0b1f3a] text-white px-3 py-1 text-xs font-semibold">
                      {paymentStatusLabels[paymentData?.status] || 'Belum Dibayar'}
                    </span>
                  </div>

                  {/* Pemberitahuan Bukti Pembayaran dari Pelanggan */}
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#0b1f3a]">
                      Pemberitahuan Bukti Pembayaran Pelanggan
                    </p>
                    {hasCustomerPaymentNotice ? (
                      <div className="space-y-2 text-xs text-slate-700">
                        <p>
                          Pelanggan telah mengirim informasi pembayaran
                          {paymentData?.method
                            ? ` via ${paymentMethodLabels[paymentData.method] || paymentData.method}`
                            : ''}
                          .
                        </p>
                        {paymentData?.proof_url ? (
                          <div className="space-y-1">
                            <span className="font-semibold text-slate-800 block">
                              Bukti Pembayaran:
                            </span>
                            <img
                              src={resolveMediaUrl(paymentData.proof_url)}
                              alt="Bukti pembayaran pelanggan"
                              className="w-full max-h-44 object-contain rounded-xl border border-slate-200 bg-white"
                            />
                          </div>
                        ) : (
                          <p className="text-slate-600 italic">
                            Tidak ada lampiran gambar bukti pembayaran (misalnya pembayaran tunai).
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-600">
                        Belum ada pemberitahuan atau bukti pembayaran dari pelanggan.
                      </p>
                    )}
                  </div>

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

                  {paymentData?.status !== 'lunas' && (
                    <form onSubmit={handleSavePaymentBill} className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Nominal Biaya Service (Rp)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="500"
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={savingPayment}
                        className="w-full rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition"
                      >
                        {savingPayment ? 'Menyimpan...' : 'Simpan Nominal Tagihan'}
                      </button>
                    </form>
                  )}

                  {paymentData?.status !== 'lunas' && (
                    <button
                      type="button"
                      onClick={handleConfirmPayment}
                      disabled={confirmingPayment}
                      className="w-full rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition"
                    >
                      {confirmingPayment
                        ? 'Mengonfirmasi...'
                        : 'Konfirmasi Pembayaran Lunas'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* POP-UP KONFIRMASI PEMBAYARAN BERHASIL (CENTANG HIJAU) */}
      {confirmSuccessPopup && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 text-center text-slate-800 space-y-4">
            <div className="mx-auto h-16 w-16 rounded-full bg-emerald-100 border border-emerald-200 flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="h-10 w-10 stroke-[2.5]" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-extrabold text-slate-900">
                {successPopupTitle || 'Konfirmasi Pembayaran Berhasil'}
              </h3>
              <p className="text-sm font-semibold text-emerald-700">
                {successPopupMessage || 'Konfirmasi pembayaran sudah dilakukan.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConfirmSuccessPopup(false)}
              className="w-full rounded-xl bg-[#0b1f3a] hover:bg-[#132f54] text-white py-2.5 text-sm font-semibold transition"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* MODAL 3: LIHAT RATING & ULASAN KONSUMEN */}
      {reviewDetailOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden text-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="bg-[#0b1f3a] text-white px-5 py-4 flex items-center justify-between sticky top-0 z-10">
              <div>
                <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                  Ulasan Pesanan #{reviewDetailOrder.id}
                </p>
                <h3 className="text-base font-bold">
                  {reviewDetailOrder.nama_konsumen || reviewDetailOrder.consumer_name || 'Konsumen'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewDetailOrder(null)}
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {loadingReviews ? (
                <p className="text-sm text-slate-500 text-center py-6">Memuat ulasan...</p>
              ) : orderReviews.length > 0 ? (
                orderReviews.map((rev, idx) => {
                  const imgs = Array.isArray(rev.image_urls)
                    ? rev.image_urls
                    : typeof rev.image_urls === 'string'
                    ? (() => {
                        try {
                          return JSON.parse(rev.image_urls);
                        } catch {
                          return [];
                        }
                      })()
                    : [];

                  return (
                    <div
                      key={rev.id || idx}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
                    >
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`h-4 w-4 ${
                              n <= Number(rev.rating || 0)
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300'
                            }`}
                          />
                        ))}
                        <span className="ml-1.5 text-xs font-bold text-slate-800">
                          {rev.rating} / 5
                        </span>
                      </div>

                      {rev.comment && (
                        <p className="text-sm text-slate-700 leading-relaxed">
                          {rev.comment}
                        </p>
                      )}

                      {imgs.length > 0 && (
                        <div className="grid grid-cols-3 gap-2">
                          {imgs.map((imgUrl, i) => (
                            <img
                              key={i}
                              src={resolveMediaUrl(imgUrl)}
                              alt={`Foto ulasan ${i + 1}`}
                              className="h-24 w-full object-cover rounded-lg border border-slate-200"
                            />
                          ))}
                        </div>
                      )}

                      {rev.video_url && (
                        <video
                          src={resolveMediaUrl(rev.video_url)}
                          controls
                          className="w-full max-h-52 rounded-lg border border-slate-200 bg-black"
                        />
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="text-sm text-slate-500 text-center py-6">
                  Belum ada ulasan dari konsumen untuk pesanan ini.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}