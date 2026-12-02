import { FiDownload, FiExternalLink, FiMapPin, FiRefreshCw, FiTruck } from 'react-icons/fi';

export const SHIPMENT_STATUS = {
    booked: { label: 'Waiting for courier pickup', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
    in_transit: { label: 'In transit', tone: 'bg-blue-50 text-blue-800 border-blue-200' },
    out_for_delivery: { label: 'Out for delivery', tone: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    delivered: { label: 'Delivered', tone: 'bg-green-50 text-green-800 border-green-200' },
    rto: { label: 'Returning to seller', tone: 'bg-red-50 text-red-800 border-red-200' },
    cancelled: { label: 'Courier booking cancelled', tone: 'bg-gray-50 text-gray-700 border-gray-200' },
    failed: { label: 'Lost / damaged', tone: 'bg-red-50 text-red-800 border-red-200' },
};

const fmt = (d) =>
    d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';

/**
 * Courier shipment card for seller and admin panels.
 * Shows courier, AWB, label, live status and the scan-by-scan timeline.
 */
const ShipmentTracking = ({ shipment, title = 'Shipment tracking', onRefresh, refreshing = false }) => {
    if (!shipment) return null;
    const meta = SHIPMENT_STATUS[shipment.status] || SHIPMENT_STATUS.booked;
    const events = Array.isArray(shipment.events) ? shipment.events : [];

    return (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200">
            <div className="p-4 border-b border-gray-200 flex items-center justify-between gap-3">
                <h2 className="font-semibold text-gray-800 flex items-center gap-2">
                    <FiTruck /> {title}
                </h2>
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${meta.tone}`}>{meta.label}</span>
            </div>

            <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                <div>
                    <p className="text-gray-500">Courier</p>
                    <p className="font-medium text-gray-800">{shipment.courierName || '—'}</p>
                </div>
                <div>
                    <p className="text-gray-500">AWB / tracking no.</p>
                    <p className="font-mono font-medium text-gray-800 break-all">{shipment.awb || '—'}</p>
                </div>
                <div>
                    <p className="text-gray-500">Current location</p>
                    <p className="font-medium text-gray-800">{shipment.currentLocation || '—'}</p>
                </div>
                <div>
                    <p className="text-gray-500">Expected delivery</p>
                    <p className="font-medium text-gray-800">
                        {shipment.estimatedDelivery ? new Date(shipment.estimatedDelivery).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—'}
                    </p>
                </div>
            </div>

            <div className="px-4 pb-4 flex flex-wrap gap-2">
                {shipment.labelUrl && (
                    <a href={shipment.labelUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700">
                        <FiDownload /> Shipping label
                    </a>
                )}
                {shipment.trackingUrl && (
                    <a href={shipment.trackingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 text-sm hover:bg-gray-50">
                        <FiExternalLink /> Courier page
                    </a>
                )}
                {onRefresh && ['booked', 'in_transit', 'out_for_delivery'].includes(shipment.status) && (
                    <button type="button" onClick={onRefresh} disabled={refreshing} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 text-sm hover:bg-gray-50 disabled:opacity-50">
                        <FiRefreshCw className={refreshing ? 'animate-spin' : ''} /> Refresh
                    </button>
                )}
                {shipment.provider === 'mock' && (
                    <span className="text-xs text-amber-700 self-center">Test mode: Shiprocket keys not added yet, tracking is simulated.</span>
                )}
            </div>

            <div className="border-t border-gray-200 p-4">
                {events.length === 0 ? (
                    <p className="text-sm text-gray-500">
                        {shipment.status === 'booked' ? 'Waiting for the courier to pick up the parcel.' : 'No scans yet.'}
                    </p>
                ) : (
                    <ol className="space-y-3">
                        {events.map((e, i) => (
                            <li key={i} className="flex gap-3">
                                <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${i === 0 ? 'bg-primary-600' : 'bg-gray-300'}`} />
                                <div className="min-w-0">
                                    <p className="text-sm text-gray-800">{e.status}{e.activity && e.activity !== e.status ? ` — ${e.activity}` : ''}</p>
                                    <p className="text-xs text-gray-500 flex items-center gap-1">
                                        {e.location && <><FiMapPin className="flex-shrink-0" /> {e.location} · </>}
                                        {fmt(e.at)}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ol>
                )}
                {shipment.lastSyncedAt && <p className="mt-3 text-xs text-gray-400">Last updated {fmt(shipment.lastSyncedAt)}</p>}
            </div>
        </div>
    );
};

export default ShipmentTracking;
