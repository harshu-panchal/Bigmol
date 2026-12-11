import { useState, useEffect } from 'react';
import { FiSave, FiFileText, FiExternalLink } from 'react-icons/fi';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import * as adminService from '../../services/adminService';

const TermsConditions = () => {
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fetchPolicy = async () => {
      setLoading(true);
      try {
        const response = await adminService.getPolicy('terms-conditions');
        setContent(response.data?.content || '');
      } catch (error) {
        console.error(error);
        toast.error('Failed to load terms and conditions');
      } finally {
        setLoading(false);
      }
    };
    fetchPolicy();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await adminService.updatePolicy('terms-conditions', content);
      toast.success('Terms and conditions saved successfully');
    } catch (error) {
      console.error(error);
      toast.error('Failed to save terms and conditions');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between lg:justify-end gap-4">
        <div className="lg:hidden">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">Terms & Conditions</h1>
          <p className="text-sm sm:text-base text-gray-600">Manage your store's terms and conditions</p>
        </div>
        <div className="flex items-center gap-2">
        <a
          href="/terms-conditions"
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 font-semibold text-sm"
        >
          <FiExternalLink />
          <span>View live page</span>
        </a>
        <button
          onClick={handleSave}
          disabled={saving || loading}
          className="flex items-center gap-2 px-4 py-2 gradient-green text-white rounded-lg hover:shadow-glow-green transition-all font-semibold text-sm disabled:opacity-50"
        >
          {saving ? (
            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
          ) : (
            <FiSave />
          )}
          <span>{saving ? 'Saving...' : 'Save Policy'}</span>
        </button>
        </div>
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
        <div className="flex items-center gap-2 mb-4">
          <FiFileText className="text-primary-600" />
          <h3 className="font-semibold text-gray-800">Terms & Conditions Content</h3>
        </div>
        {loading ? (
          <div className="flex justify-center p-20">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
          </div>
        ) : (
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={20}
            className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono text-sm"
            placeholder="Enter terms and conditions content..."
          />
        )}
      </div>
    </motion.div>
  );
};

export default TermsConditions;
