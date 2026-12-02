import asyncHandler from '../utils/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import ApiError from '../utils/ApiError.js';
import mongoose from 'mongoose';
import SupportTicket from '../models/SupportTicket.model.js';
import TicketType from '../models/TicketType.model.js';
import Admin from '../models/Admin.model.js';
import Order from '../models/Order.model.js';
import { createNotification } from '../services/notification.service.js';

const PRIORITIES = ['low', 'medium', 'high'];

const shortId = (id) => `TKT-${String(id).slice(-6).toUpperCase()}`;

/** Up to 5 uploaded-file URLs (https only). */
const cleanAttachments = (list) => {
    if (list === undefined || list === null) return [];
    if (!Array.isArray(list) || list.length > 5) throw new ApiError(400, 'You can attach up to 5 files.');
    return list.map((u) => String(u || '').trim()).filter(Boolean).map((u) => {
        if (!/^https:\/\/[^\s]+$/i.test(u) || u.length > 500) throw new ApiError(400, 'Invalid attachment.');
        return u;
    });
};

const serialize = (t) => ({
    id: t._id,
    ticketNo: shortId(t._id),
    subject: t.subject,
    type: t.ticketTypeId?.name || 'General',
    priority: t.priority,
    status: t.status,
    orderId: t.orderId || null,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    lastReplyFromSupport: t.messages?.length ? t.messages[t.messages.length - 1].senderType === 'admin' : false,
});

/**
 * Support tickets opened by sellers or customers and answered in Admin → Support Desk.
 * makeSupportHandlers({ ownerField: 'vendorId', senderType, who: 'Seller' })
 */
export const makeSupportHandlers = ({ ownerField, senderType, who }) => {
const notifyAdmins = async (title, message, ticketId) => {
    const admins = await Admin.find({ isActive: { $ne: false } }).select('_id').lean();
    await Promise.allSettled(
        admins.map((a) =>
            createNotification({
                recipientId: a._id,
                recipientType: 'admin',
                title,
                message,
                type: 'system',
                data: { ticketId: String(ticketId), kind: 'support' },
            })
        )
    );
};

const findOwn = async (req) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Ticket not found.');
    const ticket = await SupportTicket.findOne({ _id: req.params.id, [ownerField]: req.user.id }).populate('ticketTypeId', 'name');
    if (!ticket) throw new ApiError(404, 'Ticket not found.');
    return ticket;
};

// GET /api/{vendor|user}/support/ticket-types
const getTicketTypes = asyncHandler(async (req, res) => {
    const types = await TicketType.find({ isActive: { $ne: false } }).select('name description').sort({ name: 1 }).lean();
    res.status(200).json(new ApiResponse(200, types, 'Ticket types fetched.'));
});

// GET /api/{vendor|user}/support/tickets
const getMyTickets = asyncHandler(async (req, res) => {
    const tickets = await SupportTicket.find({ [ownerField]: req.user.id })
        .populate('ticketTypeId', 'name')
        .sort({ updatedAt: -1 })
        .limit(200);
    res.status(200).json(new ApiResponse(200, tickets.map(serialize), 'Tickets fetched.'));
});

// POST /api/{vendor|user}/support/tickets { subject, description, priority, ticketTypeId? }
const createTicket = asyncHandler(async (req, res) => {
    const subject = String(req.body?.subject || '').trim();
    const description = String(req.body?.description || '').trim();
    const priority = PRIORITIES.includes(req.body?.priority) ? req.body.priority : 'medium';
    const ticketTypeId = mongoose.isValidObjectId(req.body?.ticketTypeId) ? req.body.ticketTypeId : undefined;
    const attachments = cleanAttachments(req.body?.attachments);
    // Optional related order: must be one of the owner's own orders.
    const orderNo = String(req.body?.orderId || '').trim().toUpperCase();
    if (orderNo) {
        const ownsOrder = ownerField === 'vendorId'
            ? { 'vendorItems.vendorId': req.user.id }
            : { userId: req.user.id };
        const order = await Order.exists({ orderId: orderNo, ...ownsOrder });
        if (!order) throw new ApiError(400, `Order ${orderNo} was not found in your orders.`);
    }
    if (subject.length < 3) throw new ApiError(400, 'Subject is required.');
    if (description.length < 5) throw new ApiError(400, 'Please describe the problem.');
    if (subject.length > 150 || description.length > 3000) throw new ApiError(400, 'Subject or description is too long.');

    const ticket = await SupportTicket.create({
        [ownerField]: req.user.id,
        subject,
        priority,
        ticketTypeId,
        orderId: orderNo || undefined,
        messages: [{ senderId: req.user.id, senderType, message: description, attachments }],
    });
    await ticket.populate('ticketTypeId', 'name');
    notifyAdmins(`New ${who.toLowerCase()} support ticket`, `${shortId(ticket._id)}: ${subject}`, ticket._id).catch(() => {});

    res.status(201).json(new ApiResponse(201, serialize(ticket), 'Ticket created.'));
});

// GET /api/{vendor|user}/support/tickets/:id
const getMyTicket = asyncHandler(async (req, res) => {
    const ticket = await findOwn(req);
    res.status(200).json(
        new ApiResponse(200, {
            ...serialize(ticket),
            messages: ticket.messages.map((m) => ({
                id: m._id,
                from: m.senderType === 'admin' ? 'support' : 'you',
                message: m.message,
                attachments: m.attachments || [],
                createdAt: m.createdAt,
            })),
        }, 'Ticket fetched.')
    );
});

// POST /api/{vendor|user}/support/tickets/:id/messages { message }
const replyToTicket = asyncHandler(async (req, res) => {
    const message = String(req.body?.message || '').trim();
    const attachments = cleanAttachments(req.body?.attachments);
    if (!message && !attachments.length) throw new ApiError(400, 'Message is required.');
    if (message.length > 3000) throw new ApiError(400, 'Message is too long.');
    const ticket = await findOwn(req);
    ticket.messages.push({ senderId: req.user.id, senderType, message: message || '(attachment)', attachments });
    if (['resolved', 'closed'].includes(ticket.status)) ticket.status = 'open';
    await ticket.save();
    notifyAdmins(`${who} replied to a ticket`, `${shortId(ticket._id)}: ${message.slice(0, 120)}`, ticket._id).catch(() => {});
    const m = ticket.messages[ticket.messages.length - 1];
    res.status(201).json(new ApiResponse(201, { id: m._id, from: 'you', message: m.message, attachments: m.attachments || [], createdAt: m.createdAt }, 'Reply sent.'));
});

// PATCH /api/{vendor|user}/support/tickets/:id/resolve — the owner says the problem is solved.
const resolveTicket = asyncHandler(async (req, res) => {
    const ticket = await findOwn(req);
    if (['resolved', 'closed'].includes(ticket.status)) throw new ApiError(400, 'This ticket is already resolved.');
    ticket.status = 'resolved';
    await ticket.save();
    notifyAdmins(`${who} resolved a ticket`, `${shortId(ticket._id)} was marked resolved by the ${who.toLowerCase()}.`, ticket._id).catch(() => {});
    res.status(200).json(new ApiResponse(200, serialize(ticket), 'Ticket marked resolved.'));
});

return { getTicketTypes, getMyTickets, createTicket, getMyTicket, replyToTicket, resolveTicket };
};
