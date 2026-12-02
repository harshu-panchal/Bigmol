import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  FiMessageCircle,
  FiSend,
  FiUser,
  FiShoppingBag,
  FiSearch,
  FiCheckCircle,
  FiPaperclip,
  FiRefreshCw,
  FiTag,
  FiExternalLink,
  FiPackage,
  FiClock,
} from 'react-icons/fi';
import { motion } from 'framer-motion';
import { useSupportStore } from '../../../../shared/store/supportStore';
import * as adminService from '../../services/adminService';
import toast from 'react-hot-toast';

const STATUS_COLORS = {
  open: 'bg-red-50 text-red-700 border-red-200',
  in_progress: 'bg-amber-50 text-amber-700 border-amber-200',
  resolved: 'bg-green-50 text-green-700 border-green-200',
  closed: 'bg-gray-100 text-gray-700 border-gray-200',
};

const LiveChat = () => {
  const { tickets, isLoading, fetchTickets, fetchTicketById, addReply, updateTicketStatus } = useSupportStore();

  // Top view mode: 'support' (Platform tickets) vs 'order_chats' (Customer <-> Seller direct chats)
  const [viewMode, setViewMode] = useState('support');

  // Support Tickets Mode State
  const [selectedChat, setSelectedChat] = useState(null);
  const [newMessage, setNewMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [senderFilter, setSenderFilter] = useState('all'); // 'all' | 'customers' | 'sellers'
  const [statusFilter, setStatusFilter] = useState('active'); // 'active' (open & in_progress) | 'all'
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef(null);

  // Order Chats Mode State (Customer <-> Seller monitoring)
  const [orderThreads, setOrderThreads] = useState([]);
  const [selectedOrderThread, setSelectedOrderThread] = useState(null);
  const [orderMessages, setOrderMessages] = useState([]);
  const [isLoadingOrderThreads, setIsLoadingOrderThreads] = useState(false);
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const orderMessagesEndRef = useRef(null);

  // 1. Initial fetch for Support Tickets
  useEffect(() => {
    fetchTickets({ limit: 200 });
  }, [fetchTickets]);

  // 2. Background polling for ticket list (silent, every 8 seconds)
  useEffect(() => {
    const listTimer = setInterval(() => {
      fetchTickets({ limit: 200 }, true);
    }, 8000);
    return () => clearInterval(listTimer);
  }, [fetchTickets]);

  // 3. Real-time polling for active selected chat (silent, every 4 seconds)
  const activeChatId = selectedChat?.id || selectedChat?._id;
  useEffect(() => {
    if (!activeChatId) return undefined;

    const chatTimer = setInterval(async () => {
      const refreshed = await fetchTicketById(activeChatId, true);
      if (refreshed) {
        setSelectedChat((prev) => {
          if (!prev) return refreshed;
          const prevCount = prev.messages?.length || 0;
          const nextCount = refreshed.messages?.length || 0;
          if (prevCount !== nextCount || prev.status !== refreshed.status) {
            return refreshed;
          }
          return prev;
        });
      }
    }, 4000);

    return () => clearInterval(chatTimer);
  }, [activeChatId, fetchTicketById]);

  // 4. Order Chats Polling (Customer <-> Seller monitoring)
  const fetchOrderThreads = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingOrderThreads(true);
    try {
      const res = await adminService.getOrderChatThreads();
      const list = Array.isArray(res?.data) ? res.data : [];
      setOrderThreads(list);
    } catch {
      if (!silent) setOrderThreads([]);
    } finally {
      if (!silent) setIsLoadingOrderThreads(false);
    }
  }, []);

  useEffect(() => {
    if (viewMode === 'order_chats') {
      fetchOrderThreads(false);
      const timer = setInterval(() => fetchOrderThreads(true), 8000);
      return () => clearInterval(timer);
    }
  }, [viewMode, fetchOrderThreads]);

  // 5. Active Order Thread Messages Polling (Customer <-> Seller)
  const activeThreadId = selectedOrderThread?._id;
  useEffect(() => {
    if (!activeThreadId || viewMode !== 'order_chats') return undefined;

    const fetchThreadMsgs = async () => {
      try {
        const res = await adminService.getOrderChatMessages(activeThreadId);
        const data = res?.data;
        if (data?.messages) {
          setOrderMessages(data.messages);
        }
      } catch {
        // keep current
      }
    };

    fetchThreadMsgs();
    const timer = setInterval(fetchThreadMsgs, 4000);
    return () => clearInterval(timer);
  }, [activeThreadId, viewMode]);

  // Auto-scroll for Support tickets
  const selectedMessages = selectedChat?.messages || [];
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedMessages.length, selectedChat?.id]);

  // Auto-scroll for Order chats
  useEffect(() => {
    orderMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [orderMessages.length, selectedOrderThread?._id]);

  // Transform tickets into chat list
  const chats = useMemo(() => {
    return (tickets || [])
      .filter((ticket) => {
        if (statusFilter === 'active') {
          return ['open', 'in_progress'].includes(ticket.status);
        }
        return true;
      })
      .map((ticket) => {
        const lastMessage = ticket.messages?.[ticket.messages.length - 1];
        const isSeller = Boolean(ticket.vendorId || ticket.fromType === 'Seller');
        const name = ticket.customer?.name || (isSeller ? 'Seller' : 'Customer');

        return {
          id: ticket.id || ticket._id,
          name,
          email: ticket.customer?.email || '',
          phone: ticket.customer?.phone || '',
          isSeller,
          fromType: isSeller ? 'Seller' : 'Customer',
          orderId: ticket.orderId || null,
          category: ticket.category || 'General',
          lastMessage: lastMessage?.message || ticket.subject || 'No messages yet',
          status: ticket.status || 'open',
          lastActivity: ticket.updatedAt || ticket.lastUpdate || ticket.createdAt,
          messagesCount: ticket.messages?.length || 0,
        };
      });
  }, [tickets, statusFilter]);

  // Filter chats by sender type and search query
  const filteredChats = useMemo(() => {
    return chats.filter((chat) => {
      if (senderFilter === 'customers' && chat.isSeller) return false;
      if (senderFilter === 'sellers' && !chat.isSeller) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        chat.name.toLowerCase().includes(q) ||
        (chat.lastMessage && chat.lastMessage.toLowerCase().includes(q)) ||
        (chat.orderId && chat.orderId.toLowerCase().includes(q)) ||
        (chat.category && chat.category.toLowerCase().includes(q))
      );
    });
  }, [chats, senderFilter, searchQuery]);

  // Filter order threads
  const filteredOrderThreads = useMemo(() => {
    return orderThreads.filter((t) => {
      if (!orderSearchQuery.trim()) return true;
      const q = orderSearchQuery.toLowerCase();
      return (
        (t.orderDisplayId && t.orderDisplayId.toLowerCase().includes(q)) ||
        (t.customerName && t.customerName.toLowerCase().includes(q)) ||
        (t.vendorId?.storeName && t.vendorId.storeName.toLowerCase().includes(q)) ||
        (t.lastMessage && t.lastMessage.toLowerCase().includes(q))
      );
    });
  }, [orderThreads, orderSearchQuery]);

  // Stats
  const chatStats = useMemo(() => {
    const total = chats.length;
    const sellers = chats.filter((c) => c.isSeller).length;
    const customers = total - sellers;
    return { total, sellers, customers };
  }, [chats]);

  // Select a chat
  const handleSelectChat = async (chat) => {
    const detail = await fetchTicketById(chat.id);
    if (detail) {
      setSelectedChat(detail);
    }
  };

  // Send reply
  const handleSendMessage = async () => {
    const text = newMessage.trim();
    const id = selectedChat?.id || selectedChat?._id;
    if (!text || !id || isSending) return;

    setIsSending(true);
    try {
      const sent = await addReply(id, text);
      if (sent) {
        setNewMessage('');
        const refreshed = await fetchTicketById(id, true);
        if (refreshed) setSelectedChat(refreshed);
      }
    } finally {
      setIsSending(false);
    }
  };

  // Change status of active ticket directly from chat
  const handleStatusChange = async (newStatus) => {
    const id = selectedChat?.id || selectedChat?._id;
    if (!id) return;
    const ok = await updateTicketStatus(id, newStatus);
    if (ok) {
      setSelectedChat((prev) => (prev ? { ...prev, status: newStatus } : prev));
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 flex items-center gap-2">
            <FiMessageCircle className="text-primary-600" /> Support Desk & Live Chat
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Real-time support desk communications. Automatically refreshes every 4s when messages arrive.
          </p>
        </div>

        {/* Live Status indicator */}
        <div className="flex items-center gap-2 px-3 py-1.5 bg-green-50 border border-green-200 rounded-lg text-xs font-semibold text-green-700">
          <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          <span>Live Auto-Sync Active</span>
        </div>
      </div>

      {/* Top Navigation Tabs: Support Tickets vs Order Chats */}
      <div className="flex items-center gap-2 border-b border-gray-200 pb-2">
        <button
          type="button"
          onClick={() => setViewMode('support')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
            viewMode === 'support'
              ? 'bg-primary-600 text-white shadow-sm'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
          }`}
        >
          <FiMessageCircle />
          <span>Platform Support Tickets ({chats.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('order_chats')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
            viewMode === 'order_chats'
              ? 'bg-primary-600 text-white shadow-sm'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
          }`}
        >
          <FiPackage />
          <span>Customer ⟷ Seller Order Chats ({orderThreads.length})</span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* MODE 1: PLATFORM SUPPORT TICKETS                               */}
      {/* ============================================================== */}
      {viewMode === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[640px]">
          {/* Left Column: Chat Threads List */}
          <div className="lg:col-span-5 xl:col-span-4 bg-white rounded-2xl shadow-sm border border-gray-200 flex flex-col overflow-hidden">
            {/* Search & Filter Header */}
            <div className="p-3.5 border-b border-gray-200 space-y-3 bg-gray-50/50">
              <div className="relative">
                <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name, order ID..."
                  className="w-full pl-9 pr-3 py-2 bg-white border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-primary-500 shadow-sm"
                />
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center justify-between gap-1 flex-wrap">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSenderFilter('all')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      senderFilter === 'all'
                        ? 'bg-gray-900 text-white shadow-sm'
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    All ({chatStats.total})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSenderFilter('customers')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 ${
                      senderFilter === 'customers'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    <FiUser className="text-[11px]" /> Customers ({chatStats.customers})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSenderFilter('sellers')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 ${
                      senderFilter === 'sellers'
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    <FiShoppingBag className="text-[11px]" /> Sellers ({chatStats.sellers})
                  </button>
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="text-[11px] bg-white border border-gray-200 rounded-md px-2 py-1 text-gray-700 focus:outline-none"
                >
                  <option value="active">Active Only</option>
                  <option value="all">All Status</option>
                </select>
              </div>
            </div>

            {/* Conversations Scroll Area */}
            <div className="divide-y divide-gray-100 flex-1 overflow-y-auto max-h-[580px]">
              {isLoading && chats.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-12 text-gray-400 space-y-2">
                  <div className="animate-spin rounded-full h-7 w-7 border-2 border-primary-600 border-t-transparent" />
                  <p className="text-xs">Loading conversations…</p>
                </div>
              ) : filteredChats.length === 0 ? (
                <div className="p-8 text-center text-gray-500 text-xs space-y-1">
                  <p className="font-semibold text-gray-700">No conversations found</p>
                  <p className="text-gray-400">
                    {searchQuery || senderFilter !== 'all'
                      ? 'Try adjusting your search or sender filter.'
                      : 'There are no active support chats at the moment.'}
                  </p>
                </div>
              ) : (
                filteredChats.map((chat) => {
                  const isSelected = (selectedChat?.id || selectedChat?._id) === chat.id;
                  return (
                    <div
                      key={chat.id}
                      onClick={() => handleSelectChat(chat)}
                      className={`p-3.5 cursor-pointer transition-all border-l-4 ${
                        isSelected
                          ? 'bg-primary-50/60 border-primary-600'
                          : 'border-transparent hover:bg-gray-50/80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                              chat.isSeller
                                ? 'bg-purple-100 text-purple-700'
                                : 'bg-blue-100 text-blue-700'
                            }`}
                          >
                            {chat.isSeller ? <FiShoppingBag /> : <FiUser />}
                          </div>
                          <span className="font-bold text-gray-900 text-xs truncate">
                            {chat.name}
                          </span>
                        </div>

                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold whitespace-nowrap border ${
                            chat.isSeller
                              ? 'bg-purple-50 text-purple-700 border-purple-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {chat.fromType}
                        </span>
                      </div>

                      <p className="text-xs text-gray-600 line-clamp-1 pl-9">
                        {chat.lastMessage}
                      </p>

                      <div className="flex items-center justify-between text-[11px] text-gray-400 mt-2 pl-9">
                        <div className="flex items-center gap-2">
                          {chat.orderId && (
                            <span className="bg-gray-100 text-gray-700 px-1.5 py-0.5 rounded text-[10px] font-medium">
                              #{chat.orderId}
                            </span>
                          )}
                          <span className="truncate max-w-[110px] text-gray-500">
                            {chat.category}
                          </span>
                        </div>
                        <span>
                          {chat.lastActivity
                            ? new Date(chat.lastActivity).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : ''}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Active Conversation Window */}
          <div className="lg:col-span-7 xl:col-span-8 bg-white rounded-2xl shadow-sm border border-gray-200 flex flex-col overflow-hidden">
            {selectedChat ? (
              <>
                {/* Chat Header */}
                <div className="p-4 border-b border-gray-200 bg-gray-50/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold flex-shrink-0 ${
                        selectedChat.vendorId || selectedChat.fromType === 'Seller'
                          ? 'bg-purple-100 text-purple-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {selectedChat.vendorId || selectedChat.fromType === 'Seller' ? (
                        <FiShoppingBag />
                      ) : (
                        <FiUser />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-gray-900 text-sm truncate">
                          {selectedChat.customer?.name || 'Anonymous User'}
                        </h3>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                            selectedChat.vendorId || selectedChat.fromType === 'Seller'
                              ? 'bg-purple-50 text-purple-700 border-purple-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {selectedChat.fromType || (selectedChat.vendorId ? 'Seller' : 'Customer')}
                        </span>
                        {selectedChat.category && (
                          <span className="text-[10px] bg-gray-100 text-gray-700 px-2 py-0.5 rounded-full font-medium">
                            {selectedChat.category}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5 flex-wrap">
                        <span>ID: {String(selectedChat.id || selectedChat._id).slice(-6).toUpperCase()}</span>
                        {selectedChat.customer?.email && <span>• {selectedChat.customer.email}</span>}
                        {selectedChat.orderId && (
                          <a
                            href={`/admin/orders/${selectedChat.orderId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary-700 font-semibold hover:underline flex items-center gap-1"
                          >
                            Order #{selectedChat.orderId} <FiExternalLink className="text-[10px]" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Status Switcher & Actions */}
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <span className="text-xs text-gray-500 font-medium">Status:</span>
                    <select
                      value={selectedChat.status || 'open'}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In Progress</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                </div>

                {/* Messages Body */}
                <div className="flex-1 p-5 overflow-y-auto space-y-4 max-h-[460px] bg-gray-50/30">
                  {selectedMessages.length === 0 ? (
                    <div className="p-12 text-center text-gray-400 text-xs">
                      No messages in this ticket yet. Start by sending a reply below.
                    </div>
                  ) : (
                    selectedMessages.map((msg, idx) => {
                      const isAdmin = msg.senderType === 'admin';
                      const isVendor = msg.senderType === 'vendor';

                      return (
                        <div
                          key={`${msg.createdAt || idx}-${idx}`}
                          className={`flex flex-col ${isAdmin ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-sm sm:max-w-md p-3.5 rounded-2xl text-xs sm:text-sm shadow-sm ${
                              isAdmin
                                ? 'bg-primary-600 text-white rounded-br-none'
                                : isVendor
                                ? 'bg-purple-50 text-gray-900 border border-purple-200 rounded-bl-none'
                                : 'bg-white text-gray-900 border border-gray-200 rounded-bl-none'
                            }`}
                          >
                            <div
                              className={`text-[10px] font-bold mb-1 flex items-center gap-1 ${
                                isAdmin
                                  ? 'text-primary-100'
                                  : isVendor
                                  ? 'text-purple-700'
                                  : 'text-blue-700'
                              }`}
                            >
                              <span>
                                {isAdmin
                                  ? 'Support Admin'
                                  : isVendor
                                  ? `Seller (${msg.senderName || selectedChat.customer?.name || 'Vendor'})`
                                  : `Customer (${msg.senderName || selectedChat.customer?.name || 'User'})`}
                              </span>
                            </div>

                            <p className="whitespace-pre-wrap leading-relaxed">
                              {msg.message !== '(attachment)' ? msg.message : ''}
                            </p>

                            {msg.attachments && msg.attachments.length > 0 && (
                              <div className="mt-2.5 flex flex-wrap gap-2">
                                {msg.attachments.map((url, aIdx) => (
                                  <a
                                    key={aIdx}
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="group relative block overflow-hidden rounded-lg border border-gray-300"
                                  >
                                    <img
                                      src={url}
                                      alt="Attachment"
                                      className="h-16 w-16 object-cover transition-transform group-hover:scale-105"
                                    />
                                  </a>
                                ))}
                              </div>
                            )}
                          </div>

                          <span className="text-[10px] text-gray-400 mt-1 px-1">
                            {msg.createdAt
                              ? new Date(msg.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Message Input Footer */}
                <div className="p-3.5 border-t border-gray-200 bg-white">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      placeholder="Type your reply to customer/seller... (Press Enter to send)"
                      className="flex-1 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:bg-white transition-all"
                    />
                    <button
                      type="button"
                      onClick={handleSendMessage}
                      disabled={!newMessage.trim() || isSending}
                      className="flex items-center gap-1.5 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-sm transition-all disabled:opacity-50"
                    >
                      {isSending ? (
                        <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                      ) : (
                        <>
                          <FiSend /> <span>Send</span>
                        </>
                      )}
                    </button>
                    {selectedChat.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange('resolved')}
                        className="px-3 py-2.5 border border-green-300 text-green-700 bg-green-50 hover:bg-green-100 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors"
                        title="Mark ticket as resolved"
                      >
                        <FiCheckCircle className="inline mr-1" /> Resolve
                      </button>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-gray-400 space-y-3">
                <div className="w-16 h-16 rounded-2xl bg-gray-50 flex items-center justify-center text-3xl text-gray-300">
                  <FiMessageCircle />
                </div>
                <h3 className="text-base font-bold text-gray-700">No Support Chat Selected</h3>
                <p className="text-xs text-gray-500 max-w-sm">
                  Select a customer or seller conversation from the left to start live chatting and resolving inquiries.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODE 2: CUSTOMER <-> SELLER ORDER CHAT MONITORING              */}
      {/* ============================================================== */}
      {viewMode === 'order_chats' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[640px]">
          {/* Left Column: Order Threads List */}
          <div className="lg:col-span-5 xl:col-span-4 bg-white rounded-2xl shadow-sm border border-gray-200 flex flex-col overflow-hidden">
            <div className="p-3.5 border-b border-gray-200 space-y-2 bg-gray-50/50">
              <div className="relative">
                <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm" />
                <input
                  type="text"
                  value={orderSearchQuery}
                  onChange={(e) => setOrderSearchQuery(e.target.value)}
                  placeholder="Search order chats by order #, buyer, seller..."
                  className="w-full pl-9 pr-3 py-2 bg-white border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-primary-500 shadow-sm"
                />
              </div>
              <p className="text-[11px] text-gray-500">
                Direct buyer ⟷ seller order messaging. Auto-polls every 8s.
              </p>
            </div>

            <div className="divide-y divide-gray-100 flex-1 overflow-y-auto max-h-[580px]">
              {isLoadingOrderThreads && orderThreads.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-12 text-gray-400 space-y-2">
                  <div className="animate-spin rounded-full h-7 w-7 border-2 border-primary-600 border-t-transparent" />
                  <p className="text-xs">Loading order chats…</p>
                </div>
              ) : filteredOrderThreads.length === 0 ? (
                <div className="p-8 text-center text-gray-500 text-xs space-y-1">
                  <p className="font-semibold text-gray-700">No order conversations found</p>
                  <p className="text-gray-400">
                    Buyers and sellers have not started any order chats yet.
                  </p>
                </div>
              ) : (
                filteredOrderThreads.map((thread) => {
                  const isSelected = selectedOrderThread?._id === thread._id;
                  const sellerName = thread.vendorId?.storeName || thread.vendorId?.name || 'Seller';
                  return (
                    <div
                      key={thread._id}
                      onClick={() => setSelectedOrderThread(thread)}
                      className={`p-3.5 cursor-pointer transition-all border-l-4 ${
                        isSelected
                          ? 'bg-primary-50/60 border-primary-600'
                          : 'border-transparent hover:bg-gray-50/80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="min-w-0">
                          <span className="font-bold text-gray-900 text-xs truncate block">
                            Order #{thread.orderDisplayId || 'Order'}
                          </span>
                          <span className="text-[11px] text-gray-500">
                            {thread.customerName || 'Buyer'} ⟷ {sellerName}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold whitespace-nowrap border ${
                            thread.status === 'resolved'
                              ? 'bg-green-50 text-green-700 border-green-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {thread.status || 'active'}
                        </span>
                      </div>

                      <p className="text-xs text-gray-600 line-clamp-1 mt-1">
                        {thread.lastMessage || 'No messages yet'}
                      </p>

                      <div className="flex items-center justify-between text-[11px] text-gray-400 mt-2">
                        <span>
                          {thread.lastActivity
                            ? new Date(thread.lastActivity).toLocaleDateString([], { month: 'short', day: 'numeric' })
                            : ''}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Order Messages Thread */}
          <div className="lg:col-span-7 xl:col-span-8 bg-white rounded-2xl shadow-sm border border-gray-200 flex flex-col overflow-hidden">
            {selectedOrderThread ? (
              <>
                {/* Order Chat Header */}
                <div className="p-4 border-b border-gray-200 bg-gray-50/40 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-primary-100 text-primary-800 flex items-center justify-center text-sm font-bold flex-shrink-0">
                      <FiPackage />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-gray-900 text-sm">
                          Order #{selectedOrderThread.orderDisplayId}
                        </h3>
                        <a
                          href={`/admin/orders/${selectedOrderThread.orderDisplayId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary-700 font-semibold hover:underline text-xs flex items-center gap-1"
                        >
                          View Order <FiExternalLink className="text-[10px]" />
                        </a>
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Buyer: <strong className="text-gray-700">{selectedOrderThread.customerName}</strong> ({selectedOrderThread.customerEmail || 'No email'}) • Seller: <strong className="text-gray-700">{selectedOrderThread.vendorId?.storeName || 'Seller'}</strong>
                      </p>
                    </div>
                  </div>

                  <span className="text-xs px-2.5 py-1 rounded-full font-bold bg-blue-50 text-blue-700 border border-blue-200">
                    Buyer-Seller Direct
                  </span>
                </div>

                {/* Messages Stream */}
                <div className="flex-1 p-5 overflow-y-auto space-y-4 max-h-[490px] bg-gray-50/30">
                  {orderMessages.length === 0 ? (
                    <div className="p-12 text-center text-gray-400 text-xs">
                      No messages exchanged between buyer and seller in this order yet.
                    </div>
                  ) : (
                    orderMessages.map((msg, idx) => {
                      const isCustomer = msg.sender === 'customer' || msg.senderType === 'customer';
                      const isVendor = msg.sender === 'vendor' || msg.senderType === 'vendor';

                      return (
                        <div
                          key={msg.id || idx}
                          className={`flex flex-col ${isVendor ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-sm sm:max-w-md p-3.5 rounded-2xl text-xs sm:text-sm shadow-sm ${
                              isVendor
                                ? 'bg-purple-600 text-white rounded-br-none'
                                : 'bg-white text-gray-900 border border-gray-200 rounded-bl-none'
                            }`}
                          >
                            <div
                              className={`text-[10px] font-bold mb-1 flex items-center gap-1 ${
                                isVendor ? 'text-purple-100' : 'text-blue-700'
                              }`}
                            >
                              <span>
                                {isVendor
                                  ? `Seller (${selectedOrderThread.vendorId?.storeName || 'Seller'})`
                                  : `Buyer (${selectedOrderThread.customerName || 'Customer'})`}
                              </span>
                            </div>

                            <p className="whitespace-pre-wrap leading-relaxed">{msg.message}</p>
                          </div>

                          <span className="text-[10px] text-gray-400 mt-1 px-1">
                            {msg.time || msg.createdAt
                              ? new Date(msg.time || msg.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                        </div>
                      );
                    })
                  )}
                  <div ref={orderMessagesEndRef} />
                </div>

                <div className="p-3 border-t border-gray-200 bg-gray-50 text-center text-xs text-gray-500">
                  👁️ Admin observation mode: real-time monitoring of communication between customer and seller.
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-gray-400 space-y-3">
                <div className="w-16 h-16 rounded-2xl bg-gray-50 flex items-center justify-center text-3xl text-gray-300">
                  <FiPackage />
                </div>
                <h3 className="text-base font-bold text-gray-700">No Order Conversation Selected</h3>
                <p className="text-xs text-gray-500 max-w-sm">
                  Select an order thread from the list on the left to monitor communications between the buyer and the seller.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
};

export default LiveChat;
