import { useCallback, useEffect, useRef, useState } from 'react';
import { FiMessageCircle, FiSend } from 'react-icons/fi';
import api from '../../shared/utils/api';
import { Button, Card, cx } from '../ui';

const timeLabel = (t) =>
  new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Order-scoped chat with each seller in the order. Polls every 10s while open. */
const OrderChat = ({ orderId }) => {
  const [open, setOpen] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [vendorId, setVendorId] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/user/orders/${orderId}/chat`);
      const list = Array.isArray(res?.data) ? res.data : [];
      setConversations(list);
      setVendorId((cur) => cur || String(list[0]?.vendorId || ''));
    } catch {
      // keep what we have
    }
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [open, load]);

  const current = conversations.find((c) => String(c.vendorId) === vendorId);
  const messages = current?.messages || [];
  const sellerReplies = conversations.reduce((n, c) => n + c.messages.filter((m) => m.sender === 'vendor').length, 0);

  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open, messages.length]);

  const send = async (e) => {
    e.preventDefault();
    const message = text.trim();
    if (!message || !vendorId || sending) return;
    setSending(true);
    try {
      const res = await api.post(`/user/orders/${orderId}/chat`, { vendorId, message });
      const created = res?.data;
      setText('');
      if (created) {
        setConversations((prev) =>
          prev.map((c) => (String(c.vendorId) === vendorId ? { ...c, messages: [...c.messages, created] } : c)),
        );
      }
    } finally {
      setSending(false);
    }
  };

  if (!conversations.length) return null;

  return (
    <Card className="p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-primary-50 text-primary-700 flex items-center justify-center flex-shrink-0">
          <FiMessageCircle aria-hidden />
        </span>
        <div className="flex-1 min-w-0">
          <h2 className="text-[15px] font-medium text-gray-900">Message the seller</h2>
          <p className="text-[13px] text-gray-500 break-words">
            {sellerReplies ? `${sellerReplies} message${sellerReplies > 1 ? 's' : ''} from the seller` : 'Questions about this order? Ask the seller directly.'}
          </p>
        </div>
        <Button variant="tonal" size="sm" onClick={() => setOpen((o) => !o)} className="flex-shrink-0">{open ? 'Hide' : 'Open chat'}</Button>
      </div>

      {open && (
        <div className="mt-4">
          {conversations.length > 1 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {conversations.map((c) => (
                <button
                  key={c.vendorId}
                  type="button"
                  onClick={() => setVendorId(String(c.vendorId))}
                  className={cx(
                    'px-3 h-8 rounded-full text-[13px] border max-w-full truncate',
                    String(c.vendorId) === vendorId ? 'bg-gray-900 text-white border-gray-900' : 'border-gray-300 text-gray-700',
                  )}>
                  {c.vendorName}
                </button>
              ))}
            </div>
          )}

          <div ref={listRef} className="max-h-80 overflow-y-auto rounded-xl bg-gray-50 p-3 space-y-2">
            {messages.length === 0 ? (
              <p className="text-center text-[13px] text-gray-500 py-6">No messages yet. Say hello to {current?.vendorName || 'the seller'}.</p>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={cx('flex', m.sender === 'customer' ? 'justify-end' : 'justify-start')}>
                  <div
                    className={cx(
                      'max-w-[85%] rounded-2xl px-3 py-2 text-sm min-w-0',
                      m.sender === 'customer' ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-900',
                    )}>
                    <p className="whitespace-pre-wrap break-words">{m.message}</p>
                    <p className={cx('mt-1 text-[11px]', m.sender === 'customer' ? 'text-gray-300' : 'text-gray-500')}>{timeLabel(m.time)}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={send} className="mt-3 flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              placeholder="Write a message"
              className="flex-1 min-w-0 h-10 rounded-full border border-gray-300 px-4 text-sm focus:outline-none focus:border-gray-900"
            />
            <Button type="submit" size="sm" icon={FiSend} loading={sending} disabled={!text.trim()} className="flex-shrink-0">Send</Button>
          </form>
        </div>
      )}
    </Card>
  );
};

export default OrderChat;
