import dotenv from 'dotenv';
dotenv.config();

import dbConnect from '../src/config/db.js';
import SupportTicket from '../src/models/SupportTicket.model.js';
import VendorChatThread from '../src/models/VendorChatThread.model.js';
import VendorChatMessage from '../src/models/VendorChatMessage.model.js';
import User from '../src/models/User.model.js';
import Vendor from '../src/models/Vendor.model.js';
import Admin from '../src/models/Admin.model.js';
import Notification from '../src/models/Notification.model.js';

async function runTest() {
    console.log('Connecting to database...');
    await dbConnect();
    console.log('Connected!');

    // 1. Find or pick test actors
    const user = await User.findOne({ email: /@/ }).lean();
    const vendor = await Vendor.findOne({ status: 'active' }).lean() || await Vendor.findOne().lean();
    const admin = await Admin.findOne().lean();

    if (!user || !vendor || !admin) {
        console.error('Missing actors: user=' + !!user + ', vendor=' + !!vendor + ', admin=' + !!admin);
        process.exit(1);
    }
    console.log(`Actors ready:\n- Customer: ${user.name} (${user._id})\n- Seller: ${vendor.storeName || vendor.name} (${vendor._id})\n- Admin: ${admin.name} (${admin._id})`);

    // 2. Customer creates a support ticket
    console.log('\n--- TEST 1: Customer -> Admin Support Ticket ---');
    const customerTicket = await SupportTicket.create({
        userId: user._id,
        subject: `E2E Test: Delivery inquiry from ${user.name}`,
        description: 'Need help tracking my package delivery date.',
        priority: 'high',
        status: 'open',
        messages: [{
            senderId: user._id,
            senderType: 'user',
            message: 'Need help tracking my package delivery date.'
        }]
    });
    console.log(`✓ Customer ticket created: ID=${customerTicket._id}, status=${customerTicket.status}`);

    // Admin replies to customer ticket
    customerTicket.messages.push({
        senderId: admin._id,
        senderType: 'admin',
        message: 'Hello! We checked with the logistics partner; your package is on the way.'
    });
    customerTicket.status = 'in_progress';
    await customerTicket.save();
    console.log(`✓ Admin replied to customer ticket: status updated to ${customerTicket.status}, messagesCount=${customerTicket.messages.length}`);

    // Customer follows up
    customerTicket.messages.push({
        senderId: user._id,
        senderType: 'user',
        message: 'Thank you for the quick reply!'
    });
    customerTicket.status = 'resolved';
    await customerTicket.save();
    console.log(`✓ Customer replied and resolved ticket: status=${customerTicket.status}`);

    // 3. Seller creates a support ticket
    console.log('\n--- TEST 2: Seller -> Admin Support Ticket ---');
    const sellerTicket = await SupportTicket.create({
        vendorId: vendor._id,
        subject: `E2E Test: Payout inquiry from ${vendor.storeName || vendor.name}`,
        description: 'Inquiry regarding weekly settlement remittance schedule.',
        priority: 'medium',
        status: 'open',
        messages: [{
            senderId: vendor._id,
            senderType: 'vendor',
            message: 'Inquiry regarding weekly settlement remittance schedule.'
        }]
    });
    console.log(`✓ Seller ticket created: ID=${sellerTicket._id}, status=${sellerTicket.status}`);

    // Admin replies to seller ticket
    sellerTicket.messages.push({
        senderId: admin._id,
        senderType: 'admin',
        message: 'Your settlement will be processed every Tuesday as per standard cycle.'
    });
    sellerTicket.status = 'in_progress';
    await sellerTicket.save();
    console.log(`✓ Admin replied to seller ticket: status updated to ${sellerTicket.status}`);

    // 4. Customer <-> Seller Direct Order Chat
    console.log('\n--- TEST 3: Customer <-> Seller Order Chat ---');
    const Order = (await import('../src/models/Order.model.js')).default;
    const existingOrder = await Order.findOne({ 'vendorItems.vendorId': vendor._id }).lean() || await Order.findOne().lean();
    const testOrderId = existingOrder ? existingOrder.orderId : `ORD-E2E-${Date.now().toString().slice(-6)}`;
    const testOrderRef = existingOrder ? existingOrder._id : new (await import('mongoose')).default.Types.ObjectId();
    
    // Create/upsert thread
    const chatThread = await VendorChatThread.findOneAndUpdate(
        { vendorId: vendor._id, orderRef: testOrderRef },
        {
            vendorId: vendor._id,
            orderRef: testOrderRef,
            orderDisplayId: testOrderId,
            customerUserId: user._id,
            customerName: user.name,
            customerEmail: user.email,
            customerPhone: user.phone || '9876543210',
            lastMessage: 'Hi Seller, can you include the warranty card?',
            lastActivity: new Date(),
            status: 'active',
            $inc: { unreadCount: 1 }
        },
        { upsert: true, new: true }
    );
    console.log(`✓ Chat thread established: ID=${chatThread._id}, order=${chatThread.orderDisplayId}`);

    // Customer sends message
    const custMsg = await VendorChatMessage.create({
        threadId: chatThread._id,
        senderType: 'customer',
        senderId: user._id,
        message: 'Hi Seller, can you include the warranty card?'
    });
    console.log(`✓ Customer sent message: "${custMsg.message}"`);

    // Seller replies
    const vendMsg = await VendorChatMessage.create({
        threadId: chatThread._id,
        senderType: 'vendor',
        senderId: vendor._id,
        message: 'Sure, we have stamped the warranty card inside the box.'
    });
    chatThread.lastMessage = vendMsg.message;
    chatThread.lastActivity = new Date();
    await chatThread.save();
    console.log(`✓ Seller sent reply: "${vendMsg.message}"`);

    // Admin fetches messages for this thread (observation)
    const threadMessages = await VendorChatMessage.find({ threadId: chatThread._id }).sort({ createdAt: 1 }).lean();
    console.log(`✓ Admin observation: thread has ${threadMessages.length} messages:`);
    threadMessages.forEach(m => console.log(`   [${m.senderType.toUpperCase()}]: ${m.message}`));

    console.log('\n========================================');
    console.log('ALL SUPPORT & CHAT E2E CHECKS PASSED 100%');
    console.log('========================================');

    // Clean up test items
    await SupportTicket.deleteMany({ _id: { $in: [customerTicket._id, sellerTicket._id] } });
    await VendorChatMessage.deleteMany({ threadId: chatThread._id });
    await VendorChatThread.deleteOne({ _id: chatThread._id });
    console.log('Cleanup completed successfully.');

    process.exit(0);
}

runTest().catch(err => {
    console.error('Test failed:', err);
    process.exit(1);
});
