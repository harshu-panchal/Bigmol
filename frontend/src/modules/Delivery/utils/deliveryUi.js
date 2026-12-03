import toast from 'react-hot-toast';

/**
 * Duty shift presets and display styles for delivery riders.
 */
export const DUTY_STATES = [
  {
    key: 'available',
    label: 'Available',
    shortLabel: 'Online',
    hint: 'Receive nearby pickups and deliveries automatically',
    dotClass: 'bg-emerald-500',
    activePillClass: 'bg-emerald-600 text-white border-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    key: 'busy',
    label: 'Busy',
    shortLabel: 'Busy',
    hint: 'Paused for new requests while completing active stops',
    dotClass: 'bg-amber-500',
    activePillClass: 'bg-amber-600 text-white border-amber-600 shadow-sm',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    key: 'offline',
    label: 'Offline',
    shortLabel: 'Offline',
    hint: 'Off shift — switch to Available when ready to ride',
    dotClass: 'bg-slate-400',
    activePillClass: 'bg-slate-600 text-white border-slate-600 shadow-sm',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
];

export const getDutyStateMeta = (status) =>
  DUTY_STATES.find((d) => d.key === status) || DUTY_STATES[2];

/**
 * Quick decline reasons displayed as one-tap chips on mobile sheets.
 */
export const QUICK_DECLINE_REASONS = [
  'Too far from pickup location',
  'Vehicle or tyre issue',
  'Heavy traffic / delayed',
  'Shift ending soon',
];

/**
 * Map internal delivery/pickup status to consistent label & badge colors.
 */
export const getOrderStatusMeta = (status) => {
  switch (status) {
    case 'pending-acceptance':
    case 'pending':
      return {
        label: 'Accept Needed',
        detailLabel: 'Pending Acceptance',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        dotClass: 'bg-amber-500',
      };
    case 'assigned':
      return {
        label: 'Pickup Assigned',
        detailLabel: 'Return Pickup Assigned',
        badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
        dotClass: 'bg-orange-500',
      };
    case 'processing':
      return {
        label: 'To Pickup',
        detailLabel: 'Accepted · Pickup from Seller',
        badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
        dotClass: 'bg-orange-500',
      };
    case 'in-transit':
      return {
        label: 'Out for Delivery',
        detailLabel: 'Out for Delivery',
        badgeClass: 'bg-primary-50 text-primary-700 border-primary-200',
        dotClass: 'bg-primary-600',
      };
    case 'picked_up':
      return {
        label: 'Picked Up',
        detailLabel: 'Return Picked Up',
        badgeClass: 'bg-primary-50 text-primary-700 border-primary-200',
        dotClass: 'bg-primary-600',
      };
    case 'completed':
      return {
        label: 'Delivered',
        detailLabel: 'Delivered',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotClass: 'bg-emerald-600',
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        detailLabel: 'Cancelled',
        badgeClass: 'bg-red-50 text-red-700 border-red-200',
        dotClass: 'bg-red-600',
      };
    default:
      return {
        label: String(status || 'Unknown').replace(/[_-]/g, ' '),
        detailLabel: String(status || 'Unknown').replace(/[_-]/g, ' '),
        badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
        dotClass: 'bg-gray-400',
      };
  }
};

/**
 * Build a Google Maps deep link URL for one-tap turn-by-turn navigation.
 */
export const buildMapsSearchUrl = (address) => {
  const clean = String(address || '').trim();
  if (!clean) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
};

/**
 * Copy text to clipboard with user feedback toast.
 */
export const copyDeliveryText = async (value, label = 'Copied') => {
  const clean = String(value || '').trim();
  if (!clean) return;
  try {
    await navigator.clipboard.writeText(clean);
    toast.success(`${label} copied`);
  } catch {
    toast.error('Unable to copy');
  }
};
