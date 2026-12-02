import { useState } from 'react';
import { FiSend, FiBell, FiUsers, FiTarget } from 'react-icons/fi';
import { motion } from 'framer-motion';
import AnimatedSelect from '../../components/AnimatedSelect';
import toast from 'react-hot-toast';
import { sendPushNotification } from '../../services/adminService';

const PushNotifications = () => {
  const [formData, setFormData] = useState({
    title: '',
    message: '',
    target: 'all',
    link: '',
  });
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  const handleSend = async () => {
    if (!formData.title.trim() || !formData.message.trim()) {
      toast.error('Please fill in all required fields');
      return;
    }
    setSending(true);
    try {
      const res = await sendPushNotification(formData);
      const result = res?.data ?? res;
      setLastResult(result);
      toast.success(`Sent to ${result?.sent ?? 0} recipients`);
      setFormData({ title: '', message: '', target: 'all', link: '' });
    } catch {
      // api.js shows the error toast
    } finally {
      setSending(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <div className="lg:hidden">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">Push Notifications</h1>
        <p className="text-sm sm:text-base text-gray-600">Send push notifications to users</p>
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
        <form onSubmit={(e) => { e.preventDefault(); handleSend(); }} className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <FiBell className="inline mr-2" />
              Notification Title
            </label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="Enter notification title"
              required
              className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Message
            </label>
            <textarea
              value={formData.message}
              onChange={(e) => setFormData({ ...formData, message: e.target.value })}
              placeholder="Enter notification message"
              required
              rows={4}
              className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <FiTarget className="inline mr-2" />
              Target Audience
            </label>
            <AnimatedSelect
              value={formData.target}
              onChange={(e) => setFormData({ ...formData, target: e.target.value })}
              options={[
                { value: 'all', label: 'Everyone (customers, sellers, delivery partners)' },
                { value: 'customers', label: 'Customers' },
                { value: 'vendors', label: 'Sellers' },
                { value: 'delivery', label: 'Delivery partners' },
              ]}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Link (optional)
            </label>
            <input
              type="text"
              value={formData.link}
              onChange={(e) => setFormData({ ...formData, link: e.target.value })}
              placeholder="/products or /offers — opened when the notification is tapped"
              className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <p className="mt-1 text-xs text-gray-500">
              Everyone gets it in their notification list; people who allowed browser/phone notifications also get a push.
            </p>
          </div>

          <button
            type="submit"
            disabled={sending}
            className="w-full disabled:opacity-60 flex items-center justify-center gap-2 px-6 py-3 gradient-green text-white rounded-lg hover:shadow-glow-green transition-all font-semibold"
          >
            <FiSend />
            <span>{sending ? 'Sending…' : 'Send Notification'}</span>
          </button>
        </form>
        {lastResult && (
          <p className="mt-4 text-sm text-gray-600">
            <FiUsers className="inline mr-1" />
            Last send: {lastResult.sent} recipients
            {lastResult.counts && ` (${Object.entries(lastResult.counts).map(([k, v]) => `${v} ${k === 'user' ? 'customers' : k === 'vendor' ? 'sellers' : 'delivery partners'}`).join(', ')})`}
          </p>
        )}
      </div>
    </motion.div>
  );
};

export default PushNotifications;

