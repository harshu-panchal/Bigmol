import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { FiRefreshCw } from "react-icons/fi";
import StatsCards from "../components/Analytics/StatsCards";
import PerformanceAnalyticsHub from "../components/Analytics/PerformanceAnalyticsHub";
import OrderStatusPieChart from "../components/Analytics/OrderStatusPieChart";
import TopProducts from "../components/Analytics/TopProducts";
import RecentOrders from "../components/Analytics/RecentOrders";
import DashboardPulse from "../components/Analytics/DashboardPulse";
import TimePeriodFilter from "../components/Analytics/TimePeriodFilter";
import ExportButton from "../components/ExportButton";
import { formatCurrency, getDateRange } from "../utils/adminHelpers";
import {
  getDashboardStats,
  getRevenueData,
  getOrderStatusBreakdown,
  getTopProducts,
  getCustomerGrowth,
  getRecentOrders,
} from "../services/adminService";

const DashboardSkeleton = () => (
  <div className="space-y-6 animate-pulse">
    {/* Header Skeleton */}
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-2">
        <div className="h-7 w-48 bg-gray-200 rounded-lg"></div>
        <div className="h-4 w-72 bg-gray-100 rounded"></div>
      </div>
      <div className="flex items-center gap-3">
        <div className="h-9 w-44 bg-gray-200 rounded-lg"></div>
        <div className="h-9 w-28 bg-gray-200 rounded-lg"></div>
      </div>
    </div>

    {/* Quick Bar Skeleton */}
    <div className="h-14 bg-gray-100 rounded-2xl"></div>

    {/* KPI Cards Skeleton */}
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-32 bg-gray-100 rounded-2xl p-5 space-y-3">
          <div className="flex justify-between items-center">
            <div className="h-3 w-20 bg-gray-200 rounded"></div>
            <div className="h-8 w-8 bg-gray-200 rounded-lg"></div>
          </div>
          <div className="h-7 w-28 bg-gray-200 rounded"></div>
          <div className="h-3 w-36 bg-gray-200 rounded"></div>
        </div>
      ))}
    </div>

    {/* Charts Skeleton */}
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-8 h-96 bg-gray-100 rounded-2xl"></div>
      <div className="lg:col-span-4 h-96 bg-gray-100 rounded-2xl"></div>
    </div>

    {/* Products & Orders Skeleton */}
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="h-80 bg-gray-100 rounded-2xl"></div>
      <div className="h-80 bg-gray-100 rounded-2xl"></div>
    </div>
  </div>
);

const Dashboard = () => {
  const navigate = useNavigate();
  const [period, setPeriod] = useState("month");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedOnce = useRef(false);

  const [stats, setStats] = useState({
    totalRevenue: 0,
    totalOrders: 0,
    totalProducts: 0,
    totalCustomers: 0,
    totalVendors: 0,
    pendingOrders: 0,
    revenueChange: 0,
    ordersChange: 0,
    customersChange: 0,
    productsChange: 0,
  });

  const [revenueData, setRevenueData] = useState([]);
  const [orderStatusData, setOrderStatusData] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [customerGrowth, setCustomerGrowth] = useState([]);
  const [recentOrders, setRecentOrders] = useState([]);

  const mapUiPeriodToApiPeriod = (uiPeriod) => {
    if (uiPeriod === "today" || uiPeriod === "week" || uiPeriod === "month") return "daily";
    return "monthly";
  };

  const getDateFromBucket = (bucket = "", apiPeriod = "monthly") => {
    if (!bucket) return new Date();

    if (apiPeriod === "daily") {
      const parts = String(bucket).split("-").map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) {
        return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
      }
      const d = new Date(bucket);
      return Number.isNaN(d.getTime()) ? new Date() : d;
    }

    if (apiPeriod === "weekly") {
      const [yearStr, weekStr] = String(bucket).split("-");
      const year = Number(yearStr);
      const week = Number(weekStr);
      if (Number.isNaN(year) || Number.isNaN(week)) return new Date();

      const firstDay = new Date(year, 0, 1);
      const dayOffset = (week - 1) * 7;
      return new Date(
        firstDay.getFullYear(),
        firstDay.getMonth(),
        firstDay.getDate() + dayOffset
      );
    }

    const [yStr, mStr] = String(bucket).split("-");
    const y = Number(yStr);
    const m = Number(mStr);
    if (Number.isFinite(y) && Number.isFinite(m) && m >= 1 && m <= 12) {
      return new Date(y, m - 1, 15, 12, 0, 0);
    }
    const monthlyDate = new Date(`${bucket}-01`);
    return Number.isNaN(monthlyDate.getTime()) ? new Date() : monthlyDate;
  };

  const normalizeRevenueData = (data, apiPeriod) =>
    (data || []).map((item) => ({
      date: getDateFromBucket(item._id, apiPeriod).toISOString(),
      bucket: item._id || "",
      revenue: item.revenue || 0,
      orders: item.orders || 0,
    }));

  const fetchDashboardData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else if (!hasLoadedOnce.current) {
      setLoading(true);
    }

    try {
      const apiPeriod = mapUiPeriodToApiPeriod(period);
      const range = getDateRange(period);
      const rangeParams = {
        startDate: range.start.toISOString(),
        endDate: range.end.toISOString(),
      };

      const [
        statsRes,
        revenueRes,
        orderStatusRes,
        topProductsRes,
        customerGrowthRes,
        recentOrdersRes,
      ] = await Promise.allSettled([
        getDashboardStats(period),
        getRevenueData(apiPeriod, rangeParams),
        getOrderStatusBreakdown(),
        getTopProducts(),
        getCustomerGrowth(apiPeriod),
        getRecentOrders(),
      ]);

      if (statsRes.status === "fulfilled") {
        const d = statsRes.value.data;
        setStats({
          totalRevenue: d.totalRevenue || 0,
          totalOrders: d.totalOrders || 0,
          totalProducts: d.totalProducts || 0,
          totalCustomers: d.totalUsers || 0,
          totalVendors: d.totalVendors || 0,
          pendingOrders: d.pendingOrders || 0,
          revenueChange: d.revenueChange || 0,
          ordersChange: d.ordersChange || 0,
          customersChange: d.customersChange || 0,
          productsChange: d.productsChange || 0,
        });
      }

      if (revenueRes.status === "fulfilled") {
        setRevenueData(normalizeRevenueData(revenueRes.value.data, apiPeriod));
      } else {
        setRevenueData([]);
      }

      if (orderStatusRes.status === "fulfilled") {
        setOrderStatusData(orderStatusRes.value.data || []);
      } else {
        setOrderStatusData([]);
      }

      if (topProductsRes.status === "fulfilled") {
        setTopProducts(topProductsRes.value.data || []);
      } else {
        setTopProducts([]);
      }

      if (customerGrowthRes.status === "fulfilled") {
        setCustomerGrowth(customerGrowthRes.value.data || []);
      } else {
        setCustomerGrowth([]);
      }

      if (recentOrdersRes.status === "fulfilled") {
        setRecentOrders(recentOrdersRes.value.data || []);
      } else {
        setRecentOrders([]);
      }
    } catch (error) {
      console.error("Dashboard fetch error:", error);
    } finally {
      hasLoadedOnce.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [period]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  if (loading && !hasLoadedOnce.current) {
    return <DashboardSkeleton />;
  }

  const currentDateFormatted = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-6 pb-8"
    >
      {/* Executive Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white rounded-2xl p-5 sm:p-6 border border-gray-200/90 shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
              Business Overview
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Live Store
            </span>
          </div>
          <p className="text-xs sm:text-sm text-gray-500">
            {currentDateFormatted} • Multi-vendor commercial operations hub
          </p>
        </div>

        {/* Controls: Time Period Filter, Export CSV & Refresh */}
        <div className="flex flex-wrap items-center gap-2">
          <TimePeriodFilter selectedPeriod={period} onPeriodChange={setPeriod} />

          <ExportButton
            data={revenueData}
            headers={[
              { label: "Period", accessor: (row) => row.bucket || row.date },
              { label: "Revenue (INR)", accessor: (row) => formatCurrency(row.revenue) },
              { label: "Orders Count", accessor: (row) => row.orders },
            ]}
            filename={`business_report_${period}`}
          />

          <button
            onClick={() => fetchDashboardData(true)}
            disabled={refreshing}
            title="Refresh analytics data"
            className="p-2 sm:p-2.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-600 transition-colors"
          >
            <FiRefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin text-primary-600" : ""}`} />
          </button>
        </div>
      </div>

      {/* Operational Attention & Quick Actions Bar */}
      <DashboardPulse
        pendingOrders={stats.pendingOrders}
        totalVendors={stats.totalVendors}
      />

      {/* Key Metric Stats Cards - 4 Clean Crisp White Cards */}
      <StatsCards stats={stats} />

      {/* Performance Hub (Revenue / Orders / Comparison) & Order Fulfillment Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 flex flex-col">
          <PerformanceAnalyticsHub data={revenueData} period={period} />
        </div>
        <div className="lg:col-span-4 flex flex-col">
          <OrderStatusPieChart data={orderStatusData} />
        </div>
      </div>

      {/* Catalog & Orders Performance Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <TopProducts products={topProducts} />
        <RecentOrders
          orders={recentOrders}
          onViewOrder={(order) => navigate(`/admin/orders/${order._id || order.orderId}`)}
        />
      </div>
    </motion.div>
  );
};

export default Dashboard;
