/**
 * Admin → Settings. Every field here is used by the app (backend: services/settings.service.js).
 * type: toggle | number | text | textarea | email | url | select | password
 */
export const SETTINGS_TABS = {
  general: [
    {
      title: 'Store details',
      note: 'Shown in the storefront footer, on the Help page and in emails.',
      fields: [
        { path: 'general.storeName', label: 'Store name', type: 'text' },
        { path: 'general.storeDescription', label: 'Short description', type: 'textarea', help: 'One or two lines under the logo in the footer.' },
        { path: 'general.contactEmail', label: 'Support email', type: 'email' },
        { path: 'general.contactPhone', label: 'Support phone', type: 'text' },
        { path: 'general.address', label: 'Address', type: 'textarea' },
        { path: 'general.businessHours', label: 'Support hours', type: 'text', placeholder: 'Mon–Sat, 10am–7pm' },
      ],
    },
    {
      title: 'Social links',
      note: 'Full links (https://…). Empty ones are hidden.',
      fields: [
        { path: 'general.socialMedia.instagram', label: 'Instagram', type: 'url' },
        { path: 'general.socialMedia.facebook', label: 'Facebook', type: 'url' },
        { path: 'general.socialMedia.twitter', label: 'X / Twitter', type: 'url' },
        { path: 'general.socialMedia.linkedin', label: 'LinkedIn', type: 'url' },
      ],
    },
    {
      title: 'Sellers',
      fields: [
        { path: 'general.vendorApprovalRequired', label: 'New sellers need approval', type: 'toggle', help: 'Off = sellers can sell as soon as they verify their email.' },
        { path: 'general.defaultCommissionRate', label: 'Commission for new sellers (%)', type: 'number', min: 0, max: 100, step: 0.5, help: 'Change an existing seller’s rate under Vendors → Commission Rates.' },
      ],
    },
  ],
  'payment-shipping': [
    {
      title: 'Payment methods at checkout',
      note: 'Keep at least one on. Online payments go through Razorpay (keys in the server .env).',
      fields: [
        { path: 'payment.onlineEnabled', label: 'Pay online', type: 'toggle', help: 'UPI, cards, net banking and wallets.' },
        { path: 'payment.codEnabled', label: 'Cash on delivery', type: 'toggle' },
        { path: 'payment.emiEnabled', label: 'EMI', type: 'toggle' },
      ],
    },
    {
      title: 'Delivery pricing',
      note: "Shiprocket prices: customers pay the real courier price from the seller's pickup PIN to their address, for every seller (own-rider sellers too). Sellers cannot change it.",
      fields: [
        { path: 'shipping.pricingMode', label: 'How delivery is priced', type: 'select', options: [['live', 'Shiprocket courier price (store decides)'], ['seller', "Each seller's own zones and rates"]] },
        { path: 'shipping.liveRateMarkup', label: 'Add to the Shiprocket price (₹)', type: 'number', min: 0, step: 1, help: 'Per seller parcel. 0 = charge the courier price as it is.' },
      ],
    },
    {
      title: 'Default shipping',
      note: 'With Shiprocket prices: used before the customer enters an address, or when Shiprocket cannot price a route. With seller rates: used for sellers who have not set their own.',
      fields: [
        { path: 'shipping.defaultShippingRate', label: 'Delivery charge per seller (₹)', type: 'number', min: 0, step: 1, help: 'Express delivery costs double.' },
        { path: 'shipping.freeShippingThreshold', label: 'Free delivery above (₹)', type: 'number', min: 0, step: 1, help: '0 = never free.' },
        { path: 'shipping.defaultTransitDays.min', label: 'Typical delivery: fastest (days)', type: 'number', min: 0, max: 30, step: 1, help: 'After the seller dispatches. Used when a seller has not set days.' },
        { path: 'shipping.defaultTransitDays.max', label: 'Typical delivery: slowest (days)', type: 'number', min: 0, max: 30, step: 1 },
      ],
    },
    {
      title: 'Store-wide delivery rules',
      note: 'Apply to every seller, including those with their own rates.',
      fields: [
        { path: 'shipping.freeShippingAboveOrder', label: 'Free delivery on whole orders above (₹)', type: 'number', min: 0, step: 1, help: '0 = off. The store absorbs delivery for big orders.' },
        { path: 'shipping.maxSellerShipping', label: 'Most a seller can charge per order (₹)', type: 'number', min: 0, step: 1, help: '0 = no cap.' },
        { path: 'shipping.codCharge', label: 'Cash on delivery fee per seller (₹)', type: 'number', min: 0, step: 1, help: 'Used when a seller has not set their own. 0 = no fee.' },
      ],
    },
    {
      title: 'Free delivery campaigns',
      note: 'Time-limited free delivery offers for specific categories or sellers. Managed under Promotions ➔ Free Delivery.',
      fields: [
        { path: 'shipping.campaigns', label: 'Campaigns', type: 'campaigns' },
      ],
    },
  ],
  'orders-customers': [
    {
      title: 'Orders',
      fields: [
        { path: 'orders.minimumOrderValue', label: 'Minimum order value (₹)', type: 'number', min: 0, step: 1, help: '0 = no minimum. Checkout is blocked below this amount.' },
        { path: 'orders.cancellationTimeLimit', label: 'Customers can cancel within (hours)', type: 'number', min: 0, max: 720, step: 1, help: '0 = any time until the order ships.' },
        { path: 'orders.returnWindowDays', label: 'Customers can return within (days of delivery)', type: 'number', min: 0, max: 90, step: 1, help: 'Seller earnings stay on hold until this has passed.' },
      ],
    },
    {
      title: 'Seller payouts',
      note: 'Deductions start at 0%. Set the rates your accountant confirms (commonly 18% GST on commission, 1% TCS, 0.1% TDS).',
      fields: [
        { path: 'payouts.minimumPayout', label: 'Minimum payout (₹)', type: 'number', min: 0, step: 1, help: '0 = pay any amount.' },
        { path: 'payouts.gstOnCommissionRate', label: 'GST on commission (%)', type: 'number', min: 0, max: 28, step: 0.01 },
        { path: 'payouts.tcsRate', label: 'TCS on seller sales (%)', type: 'number', min: 0, max: 5, step: 0.01 },
        { path: 'payouts.tdsRate', label: 'TDS on seller sales (%)', type: 'number', min: 0, max: 5, step: 0.01 },
      ],
    },
  ],
  'products-inventory': [
    {
      title: 'Product listings',
      fields: [
        { path: 'products.itemsPerPage', label: 'Products per page (search)', type: 'number', min: 6, max: 100, step: 1 },
        {
          path: 'products.defaultSort',
          label: 'Default sort (search)',
          type: 'select',
          options: [
            ['newest', 'Newest'],
            ['popular', 'Popular'],
            ['rating', 'Top rated'],
            ['price-asc', 'Price: low to high'],
            ['price-desc', 'Price: high to low'],
          ],
        },
        {
          path: 'products.outOfStockBehavior',
          label: 'Sold-out products in listings',
          type: 'select',
          options: [
            ['show', 'Show them (marked out of stock)'],
            ['hide', 'Hide them'],
          ],
          help: 'Product pages stay reachable either way.',
        },
      ],
    },
    {
      title: 'Stock',
      fields: [
        { path: 'products.lowStockThreshold', label: 'Low-stock level for new products', type: 'number', min: 0, step: 1, help: 'Sellers can change it per product.' },
        { path: 'products.stockAlertsEnabled', label: 'Tell sellers when stock runs low', type: 'toggle', help: 'Sent when an order takes a product to its low-stock level or sells it out.' },
      ],
    },
    {
      title: 'GST',
      fields: [
        { path: 'tax.defaultTaxRate', label: 'Default GST rate (%)', type: 'number', min: 0, max: 28, step: 0.25, help: 'Used for products that have no GST rate of their own. Each product can set its own rate (Products → Tax & Pricing).' },
        {
          path: 'tax.taxCalculationMethod',
          label: 'Product prices',
          type: 'select',
          options: [
            ['exclusive', 'Exclude GST — add it at checkout'],
            ['inclusive', 'Include GST — show it as part of the price'],
          ],
        },
      ],
    },
  ],
  'content-features': [
    {
      title: 'Store features',
      note: 'Switched-off features disappear from the storefront and are refused by the server.',
      fields: [
        { path: 'features.wishlistEnabled', label: 'Wishlist', type: 'toggle' },
        { path: 'features.reviewsEnabled', label: 'Product reviews', type: 'toggle' },
        { path: 'features.couponCodesEnabled', label: 'Coupon codes at checkout', type: 'toggle' },
        { path: 'features.liveChatEnabled', label: 'Customers can message sellers about an order', type: 'toggle' },
        { path: 'features.flashSaleEnabled', label: 'Flash sale page', type: 'toggle' },
        { path: 'features.dailyDealsEnabled', label: 'Daily deals (page and home-page rail)', type: 'toggle' },
      ],
    },
    {
      title: 'Home page',
      fields: [
        {
          path: 'homepage.heroImage',
          label: 'Hero background image',
          type: 'hero-image',
          help: 'Displayed behind the storefront hero card (1600 × 900 px recommended, under 5 MB). Uploading a new image deletes the previous one.',
        },
        { path: 'homepage.heroBannerEnabled', label: 'Banners (hero and promo)', type: 'toggle' },
        { path: 'homepage.sections.categories.enabled', label: 'Shop by category', type: 'toggle' },
        { path: 'homepage.sections.deals.enabled', label: 'Deals', type: 'toggle' },
        { path: 'homepage.sections.newArrivals.enabled', label: 'New in', type: 'toggle' },
        { path: 'homepage.sections.sellers.enabled', label: 'Sellers', type: 'toggle' },
        { path: 'homepage.sections.popular.enabled', label: 'Top rated / popular', type: 'toggle' },
        { path: 'homepage.sections.brands.enabled', label: 'Brands', type: 'toggle' },
      ],
    },
    {
      title: 'Reviews',
      fields: [
        {
          path: 'reviews.moderationMode',
          label: 'Publishing',
          type: 'select',
          options: [
            ['manual', 'Seller or admin approves each review'],
            ['auto', 'Publish immediately'],
          ],
        },
        { path: 'reviews.purchaseRequired', label: 'Only customers who received the product can review', type: 'toggle' },
        { path: 'reviews.displaySettings.verifiedOnly', label: 'Show verified-purchase reviews only', type: 'toggle' },
        { path: 'reviews.displaySettings.withPhotosOnly', label: 'Show reviews with photos only', type: 'toggle' },
      ],
    },
  ],
  'notifications-seo': [
    {
      title: 'Customer emails',
      fields: [
        { path: 'notifications.email.orderConfirmation', label: 'Order confirmation', type: 'toggle', help: 'COD orders when placed; online orders once paid.' },
        { path: 'notifications.email.shippingUpdate', label: 'Order shipped', type: 'toggle' },
        { path: 'notifications.email.deliveryUpdate', label: 'Order delivered', type: 'toggle' },
      ],
    },
    {
      title: 'Admin alerts',
      note: 'Shown in the admin notification bell. Sellers always hear about their own new orders.',
      fields: [
        { path: 'notifications.admin.newOrders', label: 'New orders', type: 'toggle' },
        { path: 'notifications.admin.lowStock', label: 'Low stock / sold out', type: 'toggle' },
      ],
    },
    {
      title: 'Email sending (SMTP)',
      note: 'Leave the host empty to use the SMTP settings in the server .env file.',
      testEmail: true,
      fields: [
        { path: 'email.smtpHost', label: 'SMTP host', type: 'text', placeholder: 'smtp.gmail.com' },
        { path: 'email.smtpPort', label: 'Port', type: 'number', min: 1, max: 65535, step: 1, help: '587 (TLS) or 465 (SSL).' },
        { path: 'email.smtpUser', label: 'Username', type: 'text' },
        { path: 'email.smtpPassword', label: 'Password', type: 'password', help: 'Leave blank to keep the saved password.' },
        { path: 'email.fromName', label: 'From name', type: 'text' },
        { path: 'email.fromEmail', label: 'From email', type: 'email' },
      ],
    },
    {
      title: 'Search engines & sharing',
      fields: [
        { path: 'seo.metaTitle', label: 'Home page title', type: 'text' },
        { path: 'seo.metaDescription', label: 'Description', type: 'textarea' },
        { path: 'seo.metaKeywords', label: 'Keywords', type: 'text', placeholder: 'fashion, electronics, home' },
        { path: 'seo.ogImage', label: 'Share image URL', type: 'url', help: 'Shown when the store link is shared.' },
      ],
    },
  ],
};
