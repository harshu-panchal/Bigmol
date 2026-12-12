import SupportTicket from '../../../models/SupportTicket.model.js';
import TicketType from '../../../models/TicketType.model.js';
import VendorChatThread from '../../../models/VendorChatThread.model.js';
import VendorChatMessage from '../../../models/VendorChatMessage.model.js';
import { ApiError } from '../../../utils/ApiError.js';
import { ApiResponse } from '../../../utils/ApiResponse.js';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import mongoose from 'mongoose';
import { createNotification } from '../../../services/notification.service.js';

// Tell the seller/customer who opened the ticket that support answered or changed it.
const notifyTicketOwner = (ticket, title, message) => {
    const recipient = ticket.vendorId
        ? { recipientId: ticket.vendorId._id || ticket.vendorId, recipientType: 'vendor' }
        : ticket.userId
            ? { recipientId: ticket.userId._id || ticket.userId, recipientType: 'user' }
            : null;
    if (!recipient) return;
    createNotification({ ...recipient, title, message, type: 'system', data: { ticketId: String(ticket._id), kind: 'support' } }).catch(() => {});
};
const ticketNo = (id) => `TKT-${String(id).slice(-6).toUpperCase()}`;

const escapeRegex = (value = '') => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @desc    Get all support tickets with filtering and pagination
 * @route   GET /api/admin/support/tickets
 * @access  Private (Admin)
 */
export const getAllTickets = asyncHandler(async (req, res) => {
    const { page = 1, limit = 10, search = '', status, priority } = req.query;
    const pageNumber = Math.max(parseInt(page, 10) || 1, 1);
    const limitNumber = Math.min(100, Math.max(parseInt(limit, 10) || 10, 1));

    const filter = {};

    if (status && status !== 'all') {
        filter.status = status;
    }

    if (priority && priority !== 'all') {
        filter.priority = priority;
    }

    const searchStr = String(search || '').trim();
    if (searchStr) {
        const safeRegex = new RegExp(escapeRegex(searchStr), 'i');
        filter.$or = [
            { subject: safeRegex },
            { orderId: safeRegex },
            // If search is an ID
            ...(searchStr.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: searchStr }] : [])
        ];
    }

    const tickets = await SupportTicket.find(filter)
        .populate('userId', 'name email phone')
        .populate('vendorId', 'storeName name email')
        .populate('ticketTypeId', 'name')
        .sort({ updatedAt: -1 })
        .skip((pageNumber - 1) * limitNumber)
        .limit(limitNumber);

    const total = await SupportTicket.countDocuments(filter);

    // Normalize for frontend
    const normalizedTickets = tickets.map(ticket => ({
        ...ticket._doc,
        id: ticket._id,
        customer: ticket.userId ? {
            name: ticket.userId.name,
            email: ticket.userId.email,
            phone: ticket.userId.phone
        } : (ticket.vendorId ? {
            name: ticket.vendorId.storeName || ticket.vendorId.name,
            email: ticket.vendorId.email
        } : { name: 'Anonymous' }),
        category: ticket.ticketTypeId ? ticket.ticketTypeId.name : 'General',
        fromType: ticket.vendorId ? 'Seller' : ticket.userId ? 'Customer' : 'Unknown',
        orderId: ticket.orderId || null,
        lastUpdate: ticket.updatedAt
    }));

    res.status(200).json(
        new ApiResponse(200, {
            tickets: normalizedTickets,
            pagination: {
                total,
                page: pageNumber,
                limit: limitNumber,
                pages: Math.ceil(total / limitNumber)
            }
        }, 'Support tickets fetched successfully')
    );
});

/**
 * @desc    Get ticket details with messages
 * @route   GET /api/admin/support/tickets/:id
 * @access  Private (Admin)
 */
export const getTicketById = asyncHandler(async (req, res) => {
    const ticket = await SupportTicket.findById(req.params.id)
        .populate('userId', 'name email phone')
        .populate('vendorId', 'storeName name email')
        .populate('ticketTypeId', 'name')
        .lean();

    if (!ticket) {
        throw new ApiError(404, 'Ticket not found');
    }

    const adminIds = new Set();
    const userIds = new Set();
    const vendorIds = new Set();
    for (const msg of ticket.messages || []) {
        if (!msg.senderId || !mongoose.isValidObjectId(msg.senderId)) continue;
        const idStr = String(msg.senderId);
        if (msg.senderType === 'admin') adminIds.add(idStr);
        else if (msg.senderType === 'user') userIds.add(idStr);
        else if (msg.senderType === 'vendor') vendorIds.add(idStr);
    }

    const [admins, users, vendors] = await Promise.all([
        adminIds.size ? mongoose.model('Admin').find({ _id: { $in: [...adminIds] } }).select('name').lean() : [],
        userIds.size ? mongoose.model('User').find({ _id: { $in: [...userIds] } }).select('name').lean() : [],
        vendorIds.size ? mongoose.model('Vendor').find({ _id: { $in: [...vendorIds] } }).select('storeName name').lean() : [],
    ]);

    const adminMap = new Map(admins.map((a) => [String(a._id), a.name]));
    const userMap = new Map(users.map((u) => [String(u._id), u.name]));
    const vendorMap = new Map(vendors.map((v) => [String(v._id), v.storeName || v.name]));

    const enrichedMessages = (ticket.messages || []).map((msg) => {
        const idStr = msg.senderId ? String(msg.senderId) : '';
        let senderName = 'Unknown';
        if (msg.senderType === 'admin') senderName = adminMap.get(idStr) || 'Support Admin';
        else if (msg.senderType === 'user') senderName = userMap.get(idStr) || 'Customer';
        else if (msg.senderType === 'vendor') senderName = vendorMap.get(idStr) || 'Seller';
        return { ...msg, senderName };
    });

    // Normalize
    const normalized = {
        ...ticket,
        id: ticket._id,
        messages: enrichedMessages,
        customer: ticket.userId ? {
            name: ticket.userId.name,
            email: ticket.userId.email,
            phone: ticket.userId.phone
        } : (ticket.vendorId ? {
            name: ticket.vendorId.storeName || ticket.vendorId.name,
            email: ticket.vendorId.email
        } : { name: 'Anonymous' }),
        category: ticket.ticketTypeId ? ticket.ticketTypeId.name : 'General',
        fromType: ticket.vendorId ? 'Seller' : ticket.userId ? 'Customer' : 'Unknown',
    };

    res.status(200).json(
        new ApiResponse(200, normalized, 'Ticket details fetched successfully')
    );
});

/**
 * @desc    Update ticket status
 * @route   PATCH /api/admin/support/tickets/:id/status
 * @access  Private (Admin)
 */
export const updateTicketStatus = asyncHandler(async (req, res) => {
    const { status, priority } = req.body;

    const ticket = await SupportTicket.findById(req.params.id);

    if (!ticket) {
        throw new ApiError(404, 'Ticket not found');
    }

    if (status && !['open', 'in_progress', 'resolved', 'closed'].includes(status)) throw new ApiError(400, 'Invalid status');
    if (priority && !['low', 'medium', 'high'].includes(priority)) throw new ApiError(400, 'Invalid priority');
    const statusChanged = status && status !== ticket.status;
    if (status) ticket.status = status;
    if (priority) ticket.priority = priority;

    await ticket.save();
    if (statusChanged) {
        notifyTicketOwner(ticket, 'Support ticket updated', `${ticketNo(ticket._id)} is now ${status.replace('_', ' ')}.`);
    }

    res.status(200).json(
        new ApiResponse(200, ticket, 'Ticket status updated successfully')
    );
});

/**
 * @desc    Add message to ticket
 * @route   POST /api/admin/support/tickets/:id/messages
 * @access  Private (Admin)
 */
export const addTicketMessage = asyncHandler(async (req, res) => {
    const { message } = req.body;
    const trimmedMessage = String(message || '').trim();
    if (!trimmedMessage) {
        throw new ApiError(400, 'Message is required');
    }

    const ticket = await SupportTicket.findById(req.params.id);

    if (!ticket) {
        throw new ApiError(404, 'Ticket not found');
    }

    ticket.messages.push({
        senderId: req.user.id,
        senderType: 'admin',
        message: trimmedMessage
    });

    // Automatically set to in_progress if an admin replies
    if (ticket.status === 'open') {
        ticket.status = 'in_progress';
    }

    await ticket.save();
    notifyTicketOwner(ticket, 'Support replied to your ticket', `${ticketNo(ticket._id)}: ${trimmedMessage.slice(0, 120)}`);

    res.status(200).json(
        new ApiResponse(200, ticket.messages[ticket.messages.length - 1], 'Message added successfully')
    );
});

/**
 * @desc    Get all ticket types
 * @route   GET /api/admin/support/ticket-types
 * @access  Private (Admin)
 */
export const getAllTicketTypes = asyncHandler(async (req, res) => {
    const { status } = req.query;
    const filter = {};

    if (status === 'active') filter.isActive = true;
    if (status === 'inactive') filter.isActive = false;

    const ticketTypes = await TicketType.find(filter).sort({ createdAt: -1 });

    const normalized = ticketTypes.map((type) => ({
        ...type._doc,
        id: type._id,
        status: type.isActive ? 'active' : 'inactive',
    }));

    res.status(200).json(new ApiResponse(200, normalized, 'Ticket types fetched successfully'));
});

/**
 * @desc    Create ticket type
 * @route   POST /api/admin/support/ticket-types
 * @access  Private (Admin)
 */
export const createTicketType = asyncHandler(async (req, res) => {
    const { name, description, status } = req.body;
    const trimmedName = String(name || '').trim();

    if (!trimmedName) throw new ApiError(400, 'Ticket type name is required');

    const existing = await TicketType.findOne({ name: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') });
    if (existing) throw new ApiError(409, 'Ticket type already exists');

    const ticketType = await TicketType.create({
        name: trimmedName,
        description: String(description || '').trim(),
        isActive: status ? status === 'active' : true,
    });

    res.status(201).json(
        new ApiResponse(
            201,
            { ...ticketType._doc, id: ticketType._id, status: ticketType.isActive ? 'active' : 'inactive' },
            'Ticket type created successfully'
        )
    );
});

/**
 * @desc    Update ticket type
 * @route   PUT /api/admin/support/ticket-types/:id
 * @access  Private (Admin)
 */
export const updateTicketType = asyncHandler(async (req, res) => {
    const { name, description, status } = req.body;
    const ticketType = await TicketType.findById(req.params.id);

    if (!ticketType) throw new ApiError(404, 'Ticket type not found');

    if (name !== undefined) {
        const trimmedName = String(name || '').trim();
        if (!trimmedName) throw new ApiError(400, 'Ticket type name is required');

        const existing = await TicketType.findOne({
            _id: { $ne: req.params.id },
            name: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i'),
        });
        if (existing) throw new ApiError(409, 'Ticket type already exists');

        ticketType.name = trimmedName;
    }

    if (description !== undefined) {
        ticketType.description = String(description || '').trim();
    }

    if (status !== undefined) {
        ticketType.isActive = String(status).toLowerCase() === 'active';
    }

    await ticketType.save();

    res.status(200).json(
        new ApiResponse(
            200,
            { ...ticketType._doc, id: ticketType._id, status: ticketType.isActive ? 'active' : 'inactive' },
            'Ticket type updated successfully'
        )
    );
});

/**
 * @desc    Delete ticket type
 * @route   DELETE /api/admin/support/ticket-types/:id
 * @access  Private (Admin)
 */
export const deleteTicketType = asyncHandler(async (req, res) => {
    const ticketType = await TicketType.findByIdAndDelete(req.params.id);
    if (!ticketType) throw new ApiError(404, 'Ticket type not found');

    res.status(200).json(new ApiResponse(200, null, 'Ticket type deleted successfully'));
});

/**
 * @desc    Get all buyer-seller order chat threads (Admin observation & dispute resolution)
 * @route   GET /api/admin/support/order-chats
 * @access  Private (Admin)
 */
export const getOrderChatThreads = asyncHandler(async (req, res) => {
    const { search = '', status } = req.query;
    const filter = {};
    if (status && status !== 'all') filter.status = status;
    const searchStr = String(search || '').trim();
    if (searchStr) {
        const safeRegex = new RegExp(escapeRegex(searchStr), 'i');
        filter.$or = [
            { orderDisplayId: safeRegex },
            { customerName: safeRegex },
            { lastMessage: safeRegex },
        ];
    }
    const threads = await VendorChatThread.find(filter)
        .populate('vendorId', 'storeName name email')
        .sort({ lastActivity: -1 })
        .limit(100)
        .lean();

    res.status(200).json(new ApiResponse(200, threads, 'Order chat threads fetched successfully'));
});

/**
 * @desc    Get messages for a buyer-seller order chat thread
 * @route   GET /api/admin/support/order-chats/:threadId/messages
 * @access  Private (Admin)
 */
export const getOrderChatMessages = asyncHandler(async (req, res) => {
    const { threadId } = req.params;
    const thread = await VendorChatThread.findById(threadId).populate('vendorId', 'storeName name email').lean();
    if (!thread) throw new ApiError(404, 'Thread not found');

    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
    const before = req.query.before ? new Date(req.query.before) : null;
    const filter = { threadId, ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { $lt: before } } : {}) };
    const messages = (await VendorChatMessage.find(filter).sort({ createdAt: -1 }).limit(limit).lean()).reverse();
    res.status(200).json(new ApiResponse(200, { thread, messages }, 'Order chat messages fetched successfully'));
});
