import nodemailer from 'nodemailer';
import { getSettings } from './settings.service.js';

// SMTP from Admin → Settings → Email when filled in, otherwise from .env.
let cachedTransport = { key: '', transporter: null };
let warnedNotSetUp = false;

// Returns null when no SMTP login is set up.
const resolveMailer = async () => {
    const e = (await getSettings()).email;
    const useSettings = Boolean(e.smtpHost);
    const cfg = {
        host: useSettings ? e.smtpHost : process.env.SMTP_HOST,
        port: Number(useSettings ? e.smtpPort : process.env.SMTP_PORT) || 587,
        user: useSettings ? e.smtpUser : process.env.SMTP_USER,
        pass: useSettings ? e.smtpPassword : process.env.SMTP_PASS,
    };
    if (!cfg.host || !cfg.user || !cfg.pass) return null;
    const key = JSON.stringify(cfg);
    if (cachedTransport.key !== key) {
        cachedTransport = {
            key,
            transporter: nodemailer.createTransport({
                host: cfg.host,
                port: cfg.port,
                secure: cfg.port === 465,
                auth: { user: cfg.user, pass: cfg.pass },
            }),
        };
    }
    const storeName = (await getSettings()).general.storeName;
    return {
        transporter: cachedTransport.transporter,
        from: `"${e.fromName || process.env.FROM_NAME || storeName}" <${e.fromEmail || process.env.FROM_EMAIL || cfg.user}>`,
    };
};

/**
 * Send an email
 * @param {Object} options - { to, subject, html, text }
 * @returns null without sending when SMTP is not set up
 */
export const sendEmail = async ({ to, subject, html, text }) => {
    const mailer = await resolveMailer();
    if (!mailer) {
        if (!warnedNotSetUp) console.warn('[email] SMTP is not set up, so emails are not being sent.');
        warnedNotSetUp = true;
        return null;
    }
    const { transporter, from } = mailer;
    return transporter.sendMail({ from, to, subject, html, text });
};

export const sendOrderConfirmationEmail = async (order, userEmail) => {
    await sendEmail({
        to: userEmail,
        subject: `Order Confirmed — ${order.orderId}`,
        html: `<h2>Thank you for your order!</h2><p>Order ID: <strong>${order.orderId}</strong></p><p>Total: ₹${order.total}</p><p>Tracking: ${order.trackingNumber}</p>`,
    });
};
