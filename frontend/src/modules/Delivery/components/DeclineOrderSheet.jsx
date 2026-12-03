import { useState, useEffect } from 'react';
import BottomSheet from './BottomSheet';
import { QUICK_DECLINE_REASONS } from '../utils/deliveryUi';

/**
 * Shared mobile-friendly bottom sheet for declining an assigned order
 * with one-tap quick reason chips and optional custom note.
 */
const DeclineOrderSheet = ({
  isOpen,
  orderId,
  isSubmitting = false,
  onClose,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (isOpen) {
      setReason('');
    }
  }, [isOpen, orderId]);

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirm?.(reason.trim());
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Decline Assignment"
      subtitle={
        orderId
          ? `Let dispatch know why you cannot take order #${orderId} (optional).`
          : 'Let dispatch know why you cannot take this assignment (optional).'
      }
      maxWidthClass="sm:max-w-sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {QUICK_DECLINE_REASONS.map((preset) => {
            const selected = reason === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(selected ? '' : preset)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  selected
                    ? 'bg-gray-900 border-gray-900 text-white'
                    : 'bg-[#FAFAF8] border-gray-200 text-gray-700 hover:border-gray-400'
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>

        <div>
          <label htmlFor="decline-reason-note" className="block text-xs font-semibold text-gray-700 mb-1.5">
            Additional note
          </label>
          <textarea
            id="decline-reason-note"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Too far, vehicle issue, busy"
            className="w-full rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 focus:border-gray-900 focus:outline-none"
          />
        </div>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-11 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-sm font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex-1 h-11 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSubmitting ? 'Declining...' : 'Confirm Decline'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
};

export default DeclineOrderSheet;
