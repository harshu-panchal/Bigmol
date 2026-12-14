/**
 * Frontend fallback plain-text policies used only when the API returns empty content
 * or is unreachable, ensuring public policy routes never render blank screens.
 * Admin-saved policies from /api/policies/:type always take precedence.
 */
export const DEFAULT_POLICIES = {
  'privacy-policy': `PRIVACY POLICY — BIGMOL

Effective Date: December 12, 2026
Applies To: Customers, Sellers (Vendors), Delivery Partners, and Visitors across all BigMol panels and applications.

1. Overview
BigMol ("BigMol", "we", "our", or "us") operates a multi-vendor e-commerce marketplace connecting Customers, independent Sellers, and Delivery Partners. We respect your privacy and are committed to protecting personal and business information collected across our Customer Storefront, Seller Portal, Delivery Partner App, and Marketplace Administration panels.

By creating an account, browsing products, registering as a seller or delivery partner, placing an order, or otherwise using BigMol, you acknowledge the collection and use of information as described in this Privacy Policy.

2. Information We Collect
Depending on how you use BigMol, we collect the following categories of information:

a) Customer Information
- Account & Profile Details: Full name, email address, mobile phone number, encrypted password, and optional profile image.
- Delivery & Billing Addresses: Recipient name, street address, city, state, PIN code, country, and phone number.
- Orders & Activity: Order history, cart and wishlist items, return and refund requests, product ratings/reviews (including uploaded review photos), and support tickets or order chat messages with sellers/support.

b) Seller (Vendor) Information
- Account & Store Details: Owner full name, work email, phone number, store name, store logo, store description, and warehouse or pickup addresses.
- Tax & Compliance Details (KYC): Permanent Account Number (PAN), optional GSTIN, and business verification records.
- Payout Details: Bank account holder name, bank name, account number, IFSC code, or UPI ID required to settle seller earnings.
- Commercial Operations: Product catalog, inventory, shipping zones/rates, order fulfillment records, and seller support correspondence.

c) Delivery Partner Information
- Account & Fleet Details: Full name, email address, phone number, operating city/area, profile avatar, vehicle type, and vehicle registration number.
- Identity & KYC Documents: Driving License and Aadhaar Card documents uploaded during partner onboarding for fleet verification.
- Operational & Location Data: Shift duty availability, assigned delivery/return pickup records, OTP verification events, cash-on-delivery (COD) collection/settlement records, and, where enabled during active deliveries, location coordinates.

d) Payment & Transaction Information
- Online payments (such as UPI, cards, net banking, wallets, and EMI) are processed through authorized payment gateway partners (including Razorpay).
- BigMol stores order payment status, gateway order/payment/refund references, and transaction amounts. We do not store full card numbers, CVVs, or banking PINs on BigMol servers.

e) Technical, Notification & Session Data
- Authentication tokens (access and refresh tokens) and essential browser storage used to maintain secure panel sessions, cart items, and interface preferences.
- Firebase Cloud Messaging (FCM) device tokens when you enable push notifications for order, payout, or dispatch alerts.

3. How We Use Information
We use collected information strictly to operate, secure, and improve BigMol:
- Fulfilling customer orders, verifying deliveries and return pickups via OTP, and managing cancellations and refunds.
- Verifying seller and delivery partner applications, KYC tax records, and bank/UPI payout accounts.
- Calculating shipping rates, taxes (such as GST), marketplace commissions, and statutory deductions.
- Sending transactional communications (account verification OTPs, password reset codes, order confirmations, shipping updates, and payout notices).
- Providing customer, seller, and rider support through support tickets and order chat.
- Detecting fraud, unauthorized access, payment mismatches, and policy violations, and complying with applicable laws.

4. Information Sharing & Disclosure
BigMol does not sell your personal or business information to third parties. We share only the minimum information required in the following circumstances:
- Order Fulfillment: When you place an order, relevant recipient details (name, shipping address, and contact number) are shared with the fulfilling Seller and assigned courier or Delivery Partner to complete delivery or return pickup. On public order-tracking pages, rider phone numbers, vehicle numbers, and live GPS coordinates are redacted.
- Payment & Logistics Partners: Transaction data and shipment details are shared with payment gateways (such as Razorpay) and logistics/shipping partners (such as Shiprocket) strictly to process payments, refunds, and parcel deliveries.
- Marketplace Administration: Authorized administrators review seller, rider, order, return, and support records to resolve disputes and maintain platform safety.
- Legal & Regulatory Compliance: We may disclose information when required by law, court order, tax authorities, or valid government requests, or to protect the rights, safety, and security of BigMol and its users.

5. Data Security & Protection
We implement technical and organizational safeguards appropriate to the sensitivity of the data handled:
- Passwords are hashed using bcrypt prior to storage.
- Sensitive seller tax and payout fields (such as PAN, bank account numbers, and UPI IDs) are encrypted at rest.
- Delivery partner KYC documents are stored in protected directories accessible only via short-lived signed access tokens to authorized personnel.
- Transport security, rate limiting, and role-based access controls protect Customer, Seller, Delivery, and Admin APIs.

While we strive to protect your information, no electronic transmission or storage system is completely immune from risk. Please safeguard your account password and OTPs and never share them with others.

6. Data Retention & Your Rights
We retain account, order, tax, and settlement records for as long as your account remains active or as required to fulfill transactions, resolve disputes, and comply with tax, accounting, and legal obligations.

Subject to applicable law, you may:
- Review and update your profile, saved addresses, store details, or vehicle details directly inside your panel.
- Change your password or request a login email update (with verification).
- Disable browser or device push notifications at any time.
- Request account deactivation or data assistance through the BigMol Help & Support desk.

7. Children's Privacy
BigMol is intended for use by individuals who are at least 18 years of age (or using the platform under the supervision of a parent or legal guardian). We do not knowingly collect personal data from children under 18.

8. Changes to This Policy & Contact Us
We may update this Privacy Policy from time to time to reflect operational, legal, or regulatory updates. The updated version takes effect once published on BigMol, and the "Last updated" date reflects the latest revision.

For privacy questions, data requests, or grievances, please reach out via the Help & Support desk in your BigMol account or use the official support email, phone number, and office address listed in the BigMol storefront footer.`,

  'terms-conditions': `TERMS & CONDITIONS — BIGMOL

Effective Date: December 12, 2026
Applies To: Customers, Sellers (Vendors), Delivery Partners, and Visitors across all BigMol panels and applications.

1. Acceptance of Terms
Welcome to BigMol ("BigMol", "Platform", "we", "our", or "us"). These Terms & Conditions ("Terms") govern your access to and use of the BigMol Customer Storefront, Seller Portal, Delivery Partner App, and related websites, APIs, and services.

By registering an account, onboarding as a Seller or Delivery Partner, browsing listings, or placing an order on BigMol, you agree to be bound by these Terms, our Privacy Policy, and our Returns & Refunds Policy. If you do not agree, please do not use the Platform.

2. Eligibility & Account Responsibilities
- You must be at least 18 years old and legally capable of entering into a binding contract under applicable law to register or transact on BigMol.
- You agree to provide accurate, complete, and up-to-date information during registration, email/OTP verification, KYC checks, and checkout.
- You are responsible for maintaining the confidentiality of your password, OTPs, and session credentials, and for all activities occurring under your account.
- BigMol reserves the right to suspend, restrict, or reject accounts that contain false information, fail verification, or violate these Terms.

3. Marketplace Role & Multi-Vendor Model
BigMol operates as an online multi-vendor marketplace that enables independent Sellers to list and sell products directly to Customers, supported by integrated courier services and registered Delivery Partners.
- Product descriptions, specifications, pricing, stock availability, tax classifications (GST), warranties, and packaging are managed by the respective Seller unless explicitly stated otherwise.
- BigMol facilitates order discovery, checkout, payment collection, shipment tracking, returns, and dispute support, and is not the manufacturer of third-party Seller goods.

4. Customer Terms (Purchases, Pricing, Payments & Cancellations)
- Order Acceptance: Placing an order constitutes an offer to purchase. Orders are subject to stock availability, PIN code serviceability, and Seller/Platform confirmation.
- Pricing & Taxes: Product prices, applicable GST (inclusive or exclusive as displayed), delivery charges, coupon discounts, and any Cash on Delivery (COD) fees are displayed prior to order confirmation.
- Payments: BigMol supports online payments (processed via Razorpay) and COD where eligible. If an online payment is captured for an expired or unfulfillable order, or in the event of a verified amount mismatch, eligible refunds are initiated automatically.
- Deliveries & OTP Handover: Customers must provide an accurate delivery address and reachable phone number. Where OTP verification is required for handover or return pickup, you must inspect parcels carefully before sharing the OTP.
- Cancellations, Returns & Refunds: Order cancellations, return eligibility windows, and refund timelines are governed by BigMol's Returns & Refunds Policy and the active cancellation/return settings in effect at the time of order.

5. Seller (Vendor) Terms
By registering and operating a store through the BigMol Seller Portal, you agree to:
- Onboarding & KYC: Submit accurate identity, contact, warehouse/pickup address, PAN, optional GSTIN, and bank/UPI payout details. Store activation may require Admin verification and approval.
- Listings & Compliance: List only lawful, authentic, and accurately described products; maintain truthful pricing, stock counts, and GST rates; and refrain from selling counterfeit, expired, restricted, or illegal goods.
- Order Fulfillment: Confirm, pack, and dispatch orders within applicable handling timelines via integrated couriers (such as Shiprocket) or authorized delivery riders, and honor valid customer cancellations and return requests.
- Commissions, Deductions & Payouts: BigMol deducts agreed marketplace commission and applicable statutory charges (such as GST on commission, TCS, and TDS where configured) before settling eligible earnings after delivery and expiry of the return window. Changes to bank/UPI details may trigger a temporary payout security hold.
- Store Suspension: BigMol may pause listings, cancel unfulfilled items (with customer refunds), withhold disputed settlements, or suspend/terminate Seller accounts for repeated cancellations, policy breaches, or fraudulent conduct.

6. Delivery Partner Terms
By applying and operating via the BigMol Delivery Partner App, you agree to:
- Verification & Eligibility: Provide accurate personal, vehicle, Driving License, and Aadhaar Card KYC details, and maintain valid licensing, registration, and road-safety compliance while performing deliveries.
- Fulfillment Standards: Accept and complete assigned seller pickups, customer deliveries, and return pickups promptly and professionally, collecting Seller/Customer verification OTPs as required.
- Cash on Delivery (COD) Handling: Accurately record all COD amounts collected from Customers and settle collected cash with BigMol or the designated party within required settlement cycles. Unsettled COD balances or misuse may result in suspension or recovery action.

7. Prohibited Conduct
Users across all panels must not:
- Place fraudulent orders, abuse coupons/promotions, manipulate product reviews, or file false return or refund claims.
- Upload unlawful, defamatory, infringing, obscene, or misleading content, photos, or chat messages.
- Attempt to bypass authentication, access restricted panels or documents, scrape platform data, introduce malware, or interfere with Platform availability.

8. Intellectual Property
All BigMol trademarks, logos, interface designs, software code, and platform content (excluding Seller-owned brand assets and product media) belong to BigMol or its licensors. Sellers grant BigMol a non-exclusive license to display their store branding, product images, and catalog details for operating and promoting the marketplace.

9. Limitation of Liability & Indemnification
To the maximum extent permitted by law, BigMol provides the Platform on an "as-is" and "as-available" basis and is not liable for indirect, incidental, consequential, or punitive damages, or for delays caused by force majeure, courier disruptions, payment network outages, or inaccurate user-supplied details.

You agree to indemnify and hold BigMol harmless from claims, losses, penalties, or expenses arising out of your breach of these Terms, violation of applicable law, tax non-compliance, or infringement of third-party rights.

10. Governing Law, Disputes & Contact
These Terms are governed by the laws of India. Any disputes arising out of or relating to use of BigMol shall be subject to the exclusive jurisdiction of competent courts in India.

For questions, order issues, seller/rider assistance, or grievances, please contact us through the Help & Support desk in your BigMol account or via the official contact details shown in the BigMol storefront footer.`,

  'refund-policy': `RETURNS & REFUNDS POLICY — BIGMOL

Effective Date: December 12, 2026

1. Order Cancellations
Orders may be cancelled before dispatch within the active cancellation window shown on your order page. If a Seller or BigMol cancels an order or item due to stock unavailability or fulfillment constraints, any prepaid amount for the cancelled items is refunded automatically.

2. Returns Eligibility
Customers may request a return within the active return window after delivery for eligible items that are defective, damaged in transit, incorrect, or otherwise eligible under the applicable listing. Returned items should include original tags, accessories, and packaging where applicable.

3. Return Pickup & Verification
Once a return request is approved, a pickup is scheduled via courier or an assigned Delivery Partner. Hand over the item with OTP verification where required.

4. Refund Processing
Refunds are initiated once the cancellation is confirmed or the returned item is picked up and verified. Online payments (via Razorpay) are refunded back to the original payment method, subject to standard banking/gateway settlement timelines. For Cash on Delivery orders, once approved by BigMol, eligible refunds are credited to your BigMol wallet (or settled by bank/UPI where agreed with support) and can be used on your next order. Amounts paid from your wallet are returned to your wallet.`,
};
