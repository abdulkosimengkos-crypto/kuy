import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ExternalLink,
  HeartHandshake,
  Lock,
  MessageSquare,
  Send,
  ShieldCheck,
  UserCircle,
  Users,
  Video,
} from 'lucide-react';
import {
  AuthUser,
  CommunityEvent,
  CommunityMessage,
  CommunityRoom,
} from '../types';
import { extractYouTubeVideoId } from '../utils/notificationSound';
import {
  getCommunityStateLocal,
  sendCommunityMessageLocal,
} from '../services/localAppDb';

interface CommunityModuleProps {
  user: AuthUser;
  authToken: string | null;
  isOnline: boolean;
  onlineCount: number;
  liveMessages: CommunityMessage[];
  onSetLiveMessages: (
    updater:
      | CommunityMessage[]
      | ((prev: CommunityMessage[]) => CommunityMessage[])
  ) => void;
  rooms: CommunityRoom[];
  onSetRooms: (rooms: CommunityRoom[]) => void;
  events: CommunityEvent[];
  onSetEvents: (
    updater: CommunityEvent[] | ((prev: CommunityEvent[]) => CommunityEvent[])
  ) => void;
  onNavigateAdmin?: () => void;
}

export function CommunityModule({
  user,
  authToken,
  isOnline: _isOnline,
  onlineCount,
  liveMessages,
  onSetLiveMessages,
  rooms,
  onSetRooms,
  events,
  onSetEvents,
  onNavigateAdmin,
}: CommunityModuleProps) {
  const isAdmin = user.role === 'admin';

  const [activeRoomId, setActiveRoomId] = useState<string>('general-sharing');
  const [archiveMonth, setArchiveMonth] = useState<string>('');
  const [loadingState, setLoadingState] = useState(false);

  // Composer state (unlimited curhat messages)
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchCommunityState = useCallback(async () => {
    if (!authToken || isAdmin) return;
    setLoadingState(true);
    try {
      const body = getCommunityStateLocal(authToken);
      if (!body.ok) return;
      onSetRooms(body.rooms || []);
      onSetLiveMessages(body.messages || []);
      onSetEvents(body.events || []);
      setArchiveMonth(body.archiveMonth || '');
      if (body.rooms?.length && !body.rooms.some((r) => r.id === activeRoomId)) {
        setActiveRoomId(body.rooms[0].id);
      }
    } finally {
      setLoadingState(false);
    }
  }, [
    authToken,
    isAdmin,
    activeRoomId,
    onSetRooms,
    onSetLiveMessages,
    onSetEvents,
  ]);

  useEffect(() => {
    void fetchCommunityState();
  }, [fetchCommunityState]);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) || rooms[0] || null,
    [rooms, activeRoomId]
  );

  const roomMessages = useMemo(() => {
    if (!activeRoom) return [];
    return liveMessages.filter((m) => m.roomId === activeRoom.id);
  }, [liveMessages, activeRoom]);

  // Strict Admin Privacy Gate: Admin cannot read or browse member emotional curhats
  if (isAdmin) {
    return (
      <div className="rounded-2xl border-2 border-violet-200 bg-white p-8 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-100 text-violet-700">
          <Lock className="h-7 w-7" />
        </div>
        <div className="max-w-lg mx-auto space-y-2">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Ruang Curhat Emosional Bersifat Pribadi (Terkunci untuk Admin)
          </h2>
          <p className="text-xs sm:text-sm leading-relaxed text-slate-600">
            Sesuai kebijakan privasi website tanpa server ini, <strong>Komunitas hanya digunakan untuk curhat emosional member tanpa limit pesan</strong>. Admin tidak dapat melihat atau membaca isi curhat pengguna, dan Admin hanya bertugas mengirim postingan pengumuman serta memantau evaluasi terbatas di Panel Admin.
          </p>
        </div>
        {onNavigateAdmin && (
          <button
            type="button"
            onClick={onNavigateAdmin}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-violet-700"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Buka Panel Admin (Postingan &amp; Evaluasi)</span>
          </button>
        )}
      </div>
    );
  }

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken || !activeRoom) return;
    setErrorMsg(null);
    if (!chatText.trim()) {
      setErrorMsg('Tulis curhat emosional atau cerita Anda terlebih dahulu.');
      return;
    }

    setSendingChat(true);
    try {
      const body = sendCommunityMessageLocal(authToken, {
        roomId: activeRoom.id,
        content: chatText.trim(),
      });
      if (!body.ok || !body.message) {
        setErrorMsg(body.error || 'Gagal mengirim pesan curhat.');
        return;
      }

      onSetLiveMessages((prev) =>
        prev.some((m) => m.id === body.message!.id) ? prev : [...prev, body.message!]
      );
      setChatText('');
    } finally {
      setSendingChat(false);
    }
  };

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="rounded-lg border border-orange-300 bg-orange-50 px-4 py-2.5 text-xs font-semibold text-orange-900">
          {errorMsg}
        </div>
      )}

      {/* Community Header & Privacy Info */}
      <section className="rounded-xl border border-violet-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
              <HeartHandshake className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                Komunitas Curhat Emosional (100% Gratis · Tanpa Limit Pesan)
              </h2>
              <p className="text-xs text-slate-600">
                Ruang aman tanpa server (1 HP saja) untuk mengungkapkan perasaan &amp; curhat emosional tanpa batas — Admin tidak bisa melihat isi curhat Anda.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-800">
              <Users className="h-4 w-4 text-blue-600" />
              <span className="tabular-nums">{onlineCount} Pengguna Online</span>
            </div>
            {archiveMonth && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-700">
                <Calendar className="h-3.5 w-3.5 text-violet-600" />
                <span>Siklus Curhat: {archiveMonth}</span>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="font-bold text-slate-800">Privasi Nama &amp; Anti-Intip Admin</p>
            <p className="text-slate-600 mt-0.5">
              Nama tampil disensor otomatis (huruf awal &amp; akhir), tanpa email/foto, dan <strong>Admin tidak bisa melihat isi curhat Anda</strong>.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="font-bold text-slate-800">Bebas Curhat Tanpa Limit Pesan</p>
            <p className="text-slate-600 mt-0.5">
              Kirim curhat emosional kapan saja tanpa jeda waktu dan tanpa batas jumlah pesan untuk seluruh Member.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="font-bold text-slate-800">Website Tanpa Server (1 HP Saja)</p>
            <p className="text-slate-600 mt-0.5">
              Seluruh catatan dan curhat hanya tersimpan di perangkat ini saja serta dibersihkan otomatis tiap pergantian bulan.
            </p>
          </div>
        </div>
      </section>

      {/* Main Chat Area + Events Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
          {/* Room Tabs */}
          <div className="border-b border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <MessageSquare className="h-4 w-4 text-violet-600" />
                <span>Pilih Ruang Curhat ({rooms.length})</span>
              </p>
              <span className="inline-flex items-center gap-1 rounded-md bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-blue-800">
                Terbuka Tanpa Limit · Privasi Aman
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {rooms.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => setActiveRoomId(room.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    activeRoom?.id === room.id
                      ? 'bg-violet-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{room.name}</span>
                </button>
              ))}
            </div>

            {activeRoom?.description && (
              <p className="text-[11px] text-slate-600">{activeRoom.description}</p>
            )}
          </div>

          {/* Chat Feed */}
          <div className="p-4 space-y-3 max-h-[500px] min-h-[280px] overflow-y-auto bg-slate-50/40">
            {loadingState && roomMessages.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                Memuat ruang curhat...
              </p>
            ) : roomMessages.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                Belum ada curhat di ruang ini bulan ini. Tulis perasaan atau refleksi emosional Anda dengan aman!
              </div>
            ) : (
              roomMessages.map((msg) => {
                const ytId = extractYouTubeVideoId(msg.youtubeUrl);
                return (
                  <article
                    key={msg.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                          <UserCircle className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-slate-900 truncate block">
                            {msg.senderDisplayName}
                          </span>
                        </div>
                      </div>

                      <span className="font-mono text-[10px] text-slate-500 shrink-0">
                        {new Date(msg.createdAt).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-800 whitespace-pre-line">
                      {msg.content}
                    </p>

                    {ytId && (
                      <div className="aspect-video max-w-md overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
                        <iframe
                          src={`https://www.youtube.com/embed/${ytId}`}
                          title="Video YouTube Komunitas"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="h-full w-full"
                        />
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>

          {/* Unlimited Curhat Composer */}
          <div className="border-t border-slate-200 bg-white p-4">
            <form onSubmit={handleSendMessage} className="space-y-3">
              <textarea
                rows={2}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Ungkapkan curhat emosional atau keluh kesah Anda di sini (tanpa limit pesan, aman & tidak dapat dilihat Admin)..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm text-slate-900"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  Identitas tampil tersensor aman · Bebas kirim pesan tanpa batas
                </span>
                <button
                  type="submit"
                  disabled={sendingChat}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{sendingChat ? 'Mengirim...' : 'Kirim Curhat'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right: Upcoming Events */}
        <div className="xl:col-span-4 space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
              <Video className="h-5 w-5 text-blue-600" />
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Agenda &amp; Kegiatan Komunitas
                </h3>
                <p className="text-[11px] text-slate-500">
                  Dukungan hidup teratur, tenang &amp; positif
                </p>
              </div>
            </div>

            {events.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Belum ada agenda pertemuan mendatang.
              </p>
            ) : (
              <div className="space-y-3">
                {events.map((ev) => {
                  const ytId = extractYouTubeVideoId(ev.youtubeUrl);
                  return (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] font-bold text-blue-700">
                          {new Date(ev.eventDateTime).toLocaleString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                        <h4 className="font-display text-sm font-bold text-slate-900">
                          {ev.title}
                        </h4>
                        <p className="text-[11px] font-semibold text-violet-700">
                          Topik: {ev.topic}
                        </p>
                      </div>

                      {ev.description && (
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {ev.description}
                        </p>
                      )}

                      {ytId && (
                        <div className="aspect-video w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
                          <iframe
                            src={`https://www.youtube.com/embed/${ytId}`}
                            title={ev.title}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="h-full w-full"
                          />
                        </div>
                      )}

                      <a
                        href={ev.zoomLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        <Video className="h-3.5 w-3.5" />
                        <span>Gabung Zoom Meeting</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
