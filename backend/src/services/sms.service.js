import ApiError from '../utils/ApiError.js';

// Not their older vendorsms/pushsms.aspx: it refuses our approved DLT template ("Invalid template text").
const SEND_URL = 'https://cloud.smsindiahub.in/api/mt/SendSMS';
const DEFAULT_TEMPLATE =
    'Welcome to ${appName}, powered by ${appName}. Your OTP for registration ${otp}. This OTP is valid for 10 minutes. Please do not share it with anyone.';

const isOn = (value) => String(value || '').trim().toLowerCase() === 'true';

// The text must match the DLT-approved template exactly, or operators drop the SMS.
const buildMessage = (otp) =>
    (process.env.SMS_INDIA_HUB_TEMPLATE_TEXT || DEFAULT_TEMPLATE)
        .replaceAll('${appName}', () => process.env.APP_NAME || 'BigMol')
        .replaceAll('${otp}', () => otp);

/** Sends a login code through SMS India Hub. Throws ApiError when it was not accepted. */
export const sendOtpSms = async (phone, otp) => {
    if (!isOn(process.env.USE_REAL_SMS) || isOn(process.env.USE_MOCK_OTP)) {
        if (process.env.NODE_ENV === 'production') {
            console.error('[SMS] Real SMS is switched off. Set USE_REAL_SMS=true and USE_MOCK_OTP=false.');
            throw new ApiError(503, 'SMS service is not available right now.');
        }
        console.log(`[SMS] Mock mode, code for ${phone}: ${otp}`);
        return;
    }

    const url = new URL(SEND_URL);
    const params = {
        APIKey: process.env.SMS_INDIA_HUB_API_KEY,
        senderid: process.env.SMS_INDIA_HUB_SENDER_ID,
        channel: 'Trans',
        DCS: '0',
        flashsms: '0',
        number: `91${phone}`,
        text: buildMessage(otp),
        PEId: process.env.SMS_INDIA_HUB_PE_ID,
        DLTTemplateId: process.env.SMS_INDIA_HUB_DLT_TEMPLATE_ID,
    };
    // encodeURIComponent, not URLSearchParams: spaces must go out as %20 for the template to match.
    url.search = Object.entries(params)
        .filter(([, value]) => value)
        .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
        .join('&');

    let body;
    try {
        const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
        body = await response.text();
    } catch (err) {
        console.error(`[SMS] Request failed: ${err.name}`);
        throw new ApiError(502, 'Could not send the code. Please try again.');
    }

    // Always HTTP 200. Replies are plain text ("Success#..." / "Failed#reason") or JSON with an ErrorCode.
    const accepted = /^\s*success/i.test(body) || /"ErrorCode"\s*:\s*"?0+"?\s*[,}]/i.test(body);
    if (!accepted) {
        const reason = body.replaceAll(process.env.SMS_INDIA_HUB_API_KEY || '\0', '***').trim().slice(0, 200);
        console.error(`[SMS] Rejected by SMS India Hub: ${reason}`);
        const error = new ApiError(502, process.env.NODE_ENV === 'production'
            ? 'Could not send the code. Please try again.'
            : `SMS India Hub: ${reason || 'empty reply'}`);
        error.smsRejected = /^\s*failed/i.test(body) || /"ErrorCode"/i.test(body);
        throw error;
    }
};
