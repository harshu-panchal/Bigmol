// Offline Indian PIN code lookup from India Post's numbering plan.
// Good enough for delivery zones (state, metro, remote area); not a full post-office directory.

// First two digits → state / circle.
const STATE_BY_2 = {
    11: 'Delhi',
    12: 'Haryana', 13: 'Haryana',
    14: 'Punjab', 15: 'Punjab', 16: 'Punjab',
    17: 'Himachal Pradesh',
    18: 'Jammu and Kashmir', 19: 'Jammu and Kashmir',
    20: 'Uttar Pradesh', 21: 'Uttar Pradesh', 22: 'Uttar Pradesh', 23: 'Uttar Pradesh', 24: 'Uttar Pradesh',
    25: 'Uttar Pradesh', 26: 'Uttar Pradesh', 27: 'Uttar Pradesh', 28: 'Uttar Pradesh',
    30: 'Rajasthan', 31: 'Rajasthan', 32: 'Rajasthan', 33: 'Rajasthan', 34: 'Rajasthan',
    36: 'Gujarat', 37: 'Gujarat', 38: 'Gujarat', 39: 'Gujarat',
    40: 'Maharashtra', 41: 'Maharashtra', 42: 'Maharashtra', 43: 'Maharashtra', 44: 'Maharashtra',
    45: 'Madhya Pradesh', 46: 'Madhya Pradesh', 47: 'Madhya Pradesh', 48: 'Madhya Pradesh',
    49: 'Chhattisgarh',
    50: 'Telangana',
    51: 'Andhra Pradesh', 52: 'Andhra Pradesh', 53: 'Andhra Pradesh',
    56: 'Karnataka', 57: 'Karnataka', 58: 'Karnataka', 59: 'Karnataka',
    60: 'Tamil Nadu', 61: 'Tamil Nadu', 62: 'Tamil Nadu', 63: 'Tamil Nadu', 64: 'Tamil Nadu',
    67: 'Kerala', 68: 'Kerala', 69: 'Kerala',
    70: 'West Bengal', 71: 'West Bengal', 72: 'West Bengal', 73: 'West Bengal', 74: 'West Bengal',
    75: 'Odisha', 76: 'Odisha', 77: 'Odisha',
    78: 'Assam',
    79: 'North East',
    80: 'Bihar', 81: 'Bihar', 82: 'Bihar', 83: 'Jharkhand', 84: 'Bihar', 85: 'Bihar',
};

// Three-digit exceptions inside a two-digit block.
const STATE_BY_3 = {
    160: 'Chandigarh',
    194: 'Ladakh',
    246: 'Uttarakhand', 247: 'Uttarakhand', 248: 'Uttarakhand', 249: 'Uttarakhand', 262: 'Uttarakhand', 263: 'Uttarakhand',
    396: 'Dadra and Nagar Haveli and Daman and Diu',
    403: 'Goa',
    605: 'Puducherry',
    682: 'Kerala',
    737: 'Sikkim',
    744: 'Andaman and Nicobar Islands',
    790: 'Arunachal Pradesh', 791: 'Arunachal Pradesh', 792: 'Arunachal Pradesh',
    793: 'Meghalaya', 794: 'Meghalaya',
    795: 'Manipur',
    796: 'Mizoram',
    797: 'Nagaland', 798: 'Nagaland',
    799: 'Tripura',
    814: 'Jharkhand', 815: 'Jharkhand', 816: 'Jharkhand', 822: 'Jharkhand', 825: 'Jharkhand', 826: 'Jharkhand',
    827: 'Jharkhand', 828: 'Jharkhand', 829: 'Jharkhand', 831: 'Jharkhand', 832: 'Jharkhand', 833: 'Jharkhand',
    834: 'Jharkhand', 835: 'Jharkhand',
};

// Metro cities by their head PIN prefixes.
const METRO_BY_3 = {
    110: 'Delhi',
    400: 'Mumbai',
    700: 'Kolkata',
    600: 'Chennai',
    560: 'Bengaluru',
    500: 'Hyderabad',
    380: 'Ahmedabad',
    411: 'Pune',
};

// Areas couriers treat as remote (higher cost, longer transit).
const SPECIAL_STATES = new Set([
    'Assam', 'North East', 'Arunachal Pradesh', 'Meghalaya', 'Manipur', 'Mizoram', 'Nagaland', 'Tripura', 'Sikkim',
    'Jammu and Kashmir', 'Ladakh', 'Andaman and Nicobar Islands', 'Lakshadweep',
]);

export const INDIAN_STATES = [
    'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
    'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh',
    'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra',
    'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim',
    'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

export const normalizeState = (value) => String(value || '').trim().toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ');

export const cleanPincode = (value) => {
    const digits = String(value || '').replace(/\D/g, '');
    return /^[1-9]\d{5}$/.test(digits) ? digits : '';
};

/** { pincode, state, metro, special, area } or null when the PIN is not a valid Indian PIN. */
export const lookupPincode = (value) => {
    const pincode = cleanPincode(value);
    if (!pincode) return null;
    const p2 = Number(pincode.slice(0, 2));
    const p3 = Number(pincode.slice(0, 3));
    let state = STATE_BY_3[p3] || STATE_BY_2[p2] || '';
    if (pincode.startsWith('6825')) state = 'Lakshadweep';
    return {
        pincode,
        state,
        metro: METRO_BY_3[p3] || '',
        special: SPECIAL_STATES.has(state),
        area: pincode.slice(0, 3), // sorting district: "local" means same first three digits
    };
};

/** True when `pin` is in a list of PINs or PIN prefixes (e.g. "110" covers all of 110xxx). */
export const pincodeInList = (pin, list = []) => {
    const p = cleanPincode(pin);
    if (!p) return false;
    return (list || []).some((entry) => {
        const e = String(entry || '').replace(/\D/g, '');
        return e.length >= 2 && p.startsWith(e);
    });
};

/** "110001, 4000" → ["110001", "4000"] (2–6 digits each, de-duplicated). */
export const parsePincodeList = (value) => {
    const raw = Array.isArray(value) ? value : String(value || '').split(/[\s,;]+/);
    return [...new Set(raw.map((v) => String(v || '').replace(/\D/g, '')).filter((v) => v.length >= 2 && v.length <= 6))];
};
