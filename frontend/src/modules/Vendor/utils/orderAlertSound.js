import orderAlertSoundUrl from '../../../assets/sounds/order_alert.mp3';

const SOUND_ENABLED_KEY = 'vendor-order-sound-enabled';
const ALERT_CLAIM_PREFIX = 'vendor-order-bell:';
const CLAIM_TTL_MS = 2 * 60 * 1000;
const MIN_REPLAY_GAP_MS = 1200;
const MAX_SEEN_IDS = 300;

let sharedAudio = null;
let audioUnlocked = false;
let unlockBound = false;
let lastPlayedAt = 0;
let isLoopActive = false;
const seenOrderKeys = new Set();

const settingListeners = new Set();
const incomingOrderListeners = new Set();

const notifySettingListeners = () => {
  const enabled = isOrderSoundEnabled();
  for (const fn of settingListeners) {
    try {
      fn(enabled);
    } catch {
      // ignore subscriber errors
    }
  }
};

export const isOrderSoundEnabled = () => {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(SOUND_ENABLED_KEY) !== 'false';
  } catch {
    return true;
  }
};

export const setOrderSoundEnabled = (enabled) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
  if (!enabled) {
    stopOrderAlertSound();
  }
  notifySettingListeners();
};

export const subscribeOrderSoundSetting = (fn) => {
  settingListeners.add(fn);
  return () => settingListeners.delete(fn);
};

/**
 * Subscribe to newly claimed incoming vendor orders so the popup can open
 * regardless of whether the event came from SSE, foreground FCM, or polling.
 */
export const subscribeIncomingOrder = (fn) => {
  incomingOrderListeners.add(fn);
  return () => incomingOrderListeners.delete(fn);
};

export const emitIncomingOrder = (orderInfo) => {
  for (const fn of incomingOrderListeners) {
    try {
      fn(orderInfo);
    } catch {
      // ignore subscriber errors
    }
  }
};

const getAudio = () => {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudio) {
    sharedAudio = new Audio(orderAlertSoundUrl);
    sharedAudio.preload = 'auto';
    sharedAudio.volume = 1;
  }
  return sharedAudio;
};

const unbindUnlockListeners = () => {
  if (!unlockBound || typeof window === 'undefined') return;
  unlockBound = false;
  window.removeEventListener('pointerdown', handleUnlockGesture, true);
  window.removeEventListener('keydown', handleUnlockGesture, true);
  window.removeEventListener('touchstart', handleUnlockGesture, true);
};

const handleUnlockGesture = () => {
  if (audioUnlocked) {
    unbindUnlockListeners();
    return;
  }
  const audio = getAudio();
  if (!audio) return;

  const wasMuted = audio.muted;
  audio.muted = true;
  const playPromise = audio.play();
  if (playPromise && typeof playPromise.then === 'function') {
    playPromise
      .then(() => {
        audioUnlocked = true;
        unbindUnlockListeners();
        if (isLoopActive && isOrderSoundEnabled()) {
          audio.muted = false;
          audio.loop = true;
          audio.currentTime = 0;
          audio.play().catch(() => {});
        } else {
          audio.pause();
          audio.currentTime = 0;
          audio.muted = wasMuted;
        }
      })
      .catch(() => {
        audio.muted = wasMuted;
      });
  } else {
    audio.muted = wasMuted;
  }
};

/**
 * Registers one-time user gesture listeners so browsers allow playing
 * the order bell automatically when real-time order events arrive.
 */
export const setupOrderSoundUnlock = () => {
  if (typeof window === 'undefined' || audioUnlocked || unlockBound) return () => {};
  getAudio();
  unlockBound = true;
  window.addEventListener('pointerdown', handleUnlockGesture, { capture: true, passive: true });
  window.addEventListener('keydown', handleUnlockGesture, { capture: true, passive: true });
  window.addEventListener('touchstart', handleUnlockGesture, { capture: true, passive: true });
  return unbindUnlockListeners;
};

const trimSeenSet = () => {
  while (seenOrderKeys.size > MAX_SEEN_IDS) {
    const oldest = seenOrderKeys.values().next().value;
    if (oldest === undefined) break;
    seenOrderKeys.delete(oldest);
  }
};

/** Marks an order ID as already seen without ringing (used for initial hydration). */
export const markOrderAlertSeen = (orderKey) => {
  const key = String(orderKey || '').trim();
  if (!key) return;
  seenOrderKeys.add(key);
  trimSeenSet();
};

/**
 * Claims an order alert once across in-memory sources (SSE / FCM / polling)
 * and across multiple open seller tabs using a short-lived localStorage stamp.
 */
export const claimOrderAlert = (orderKey) => {
  const key = String(orderKey || '').trim();
  if (!key) return true;
  if (seenOrderKeys.has(key)) return false;

  const storageKey = `${ALERT_CLAIM_PREFIX}${key}`;
  const now = Date.now();
  try {
    const existing = Number(window.localStorage.getItem(storageKey) || 0);
    if (existing && now - existing < CLAIM_TTL_MS) {
      seenOrderKeys.add(key);
      trimSeenSet();
      return false;
    }
    window.localStorage.setItem(storageKey, String(now));
    window.setTimeout(() => {
      try {
        if (Number(window.localStorage.getItem(storageKey) || 0) === now) {
          window.localStorage.removeItem(storageKey);
        }
      } catch {
        // ignore storage errors
      }
    }, CLAIM_TTL_MS + 1000);
  } catch {
    // Fall back to in-memory dedup only
  }

  seenOrderKeys.add(key);
  trimSeenSet();
  return true;
};

/**
 * Plays the bell sound once (for Test or one-shot chime).
 * Returns `{ played, blocked, muted }`.
 */
export const playOrderAlertSound = async ({ force = false, loop = false } = {}) => {
  if (!force && !isOrderSoundEnabled()) {
    return { played: false, blocked: false, muted: true };
  }

  const audio = getAudio();
  if (!audio) {
    return { played: false, blocked: true, muted: false };
  }

  const now = Date.now();
  if (!force && !loop && now - lastPlayedAt < MIN_REPLAY_GAP_MS) {
    return { played: false, blocked: false, muted: false };
  }

  isLoopActive = loop;
  try {
    audio.muted = false;
    audio.loop = loop;
    if (!loop || audio.paused) {
      audio.currentTime = 0;
    }
    await audio.play();
    audioUnlocked = true;
    unbindUnlockListeners();
    lastPlayedAt = Date.now();
    return { played: true, blocked: false, muted: false };
  } catch {
    return { played: false, blocked: true, muted: false };
  }
};

export const startOrderAlertLoop = ({ force = false } = {}) =>
  playOrderAlertSound({ force, loop: true });

export const stopOrderAlertSound = () => {
  isLoopActive = false;
  const audio = sharedAudio;
  if (!audio) return;
  try {
    audio.loop = false;
    audio.pause();
    audio.currentTime = 0;
  } catch {
    // ignore audio teardown errors
  }
};

export const isNewVendorOrderNotification = (notification) => {
  if (!notification) return false;
  if (notification.isRead) return false;
  const type = String(notification.type || '').toLowerCase();
  const title = String(notification.title || '');
  return type === 'order' && /new order/i.test(title);
};

export const getOrderAlertKey = (notificationOrEvent) =>
  String(
    notificationOrEvent?.orderId ||
      notificationOrEvent?.data?.orderId ||
      notificationOrEvent?.orderRef ||
      notificationOrEvent?._id ||
      '',
  ).trim();
