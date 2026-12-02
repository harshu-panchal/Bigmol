import { makeSupportHandlers } from '../../../services/supportTicket.handlers.js';

export const { getTicketTypes, getMyTickets, createTicket, getMyTicket, replyToTicket, resolveTicket } = makeSupportHandlers({
    ownerField: 'vendorId',
    senderType: 'vendor',
    who: 'Seller',
});
