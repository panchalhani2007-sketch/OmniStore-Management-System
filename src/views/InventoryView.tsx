import React, { useState, useMemo, useEffect } from 'react';
import { 
  Boxes, 
  AlertTriangle, 
  ShieldAlert, 
  CheckCircle2, 
  Search, 
  SlidersHorizontal, 
  History, 
  ArrowUpRight, 
  Package, 
  Edit3,
  RotateCcw,
  X
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';
import { Product, Return, ROLE_PERMISSIONS } from '../types/store';
import { StockAdjustModal } from '../components/StockAdjustModal';
import { formatCurrency, resolveCurrencySymbol } from '../utils/currency';

export const InventoryView: React.FC = () => {
  const { products, categories, stockLogs, returns, settings } = useStore();
  const { role, isAuthorizedAdmin } = useAuth();
  const rolePerm = ROLE_PERMISSIONS[role];
  const canViewReturnSummary = role === 'admin' && isAuthorizedAdmin;

  const [activeTab, setActiveTab] = useState<'all' | 'low' | 'out' | 'healthy' | 'logs' | 'returns'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [returnSearchQuery, setReturnSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedProductForAdjust, setSelectedProductForAdjust] = useState<Product | null>(null);
  const [selectedProductForReturns, setSelectedProductForReturns] = useState<Product | null>(null);

  useEffect(() => {
    if (!canViewReturnSummary && activeTab === 'returns') {
      setActiveTab('all');
    }
  }, [canViewReturnSummary, activeTab]);

  const currency = resolveCurrencySymbol(settings.currencySymbol);

  // Metrics
  const outOfStockProducts = useMemo(() => products.filter(p => p.stock === 0), [products]);
  const lowStockProducts = useMemo(() => products.filter(p => p.stock > 0 && p.stock <= p.minStockAlert), [products]);
  const healthyStockProducts = useMemo(() => products.filter(p => p.stock > p.minStockAlert), [products]);
  const totalUnits = useMemo(() => products.reduce((acc, p) => acc + p.stock, 0), [products]);

  // Deduplicated return transactions from Firestore
  const uniqueReturns = useMemo(() => {
    const map = new Map<string, Return>();
    for (const ret of returns) {
      if (ret?.id && !map.has(ret.id)) {
        map.set(ret.id, ret);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [returns]);

  // Only count successfully completed return & refund transactions
  const completedReturns = useMemo(() => {
    return uniqueReturns.filter((ret) => {
      const status = (ret.refundStatus || 'completed').toString().trim().toLowerCase();
      return status === 'completed';
    });
  }, [uniqueReturns]);

  const totalCompletedRefundAmount = useMemo(
    () => completedReturns.reduce((acc, ret) => acc + Math.abs(Number(ret.totalRefund || 0)), 0),
    [completedReturns]
  );

  const returnHistoryRows = useMemo(() => {
    const rows: Array<{
      rowKey: string;
      returnId: string;
      returnNumber: string;
      productName: string;
      returnDate: string;
      quantity: number;
      restockStock?: boolean;
      refundAmount: number;
      customerName: string;
      saleNumber: string;
      refundStatus: 'completed' | 'failed' | 'cancelled';
    }> = [];

    for (const ret of uniqueReturns) {
      const rawStatus = (ret.refundStatus || 'completed').toString().trim().toLowerCase();
      const normalizedStatus: 'completed' | 'failed' | 'cancelled' =
        rawStatus === 'failed'
          ? 'failed'
          : rawStatus === 'cancelled' || rawStatus === 'canceled'
          ? 'cancelled'
          : 'completed';

      if (Array.isArray(ret.items) && ret.items.length > 0) {
        ret.items.forEach((item, idx) => {
          const qty = Number(item.quantity || 0);
          const unitRefund = Number(item.refundUnitPrice || 0);
          rows.push({
            rowKey: `${ret.id}-${item.productId || idx}-${idx}`,
            returnId: ret.id,
            returnNumber: ret.returnNumber,
            productName: item.productName || 'Unknown Product',
            returnDate: ret.createdAt,
            quantity: qty,
            restockStock: item.restockStock,
            refundAmount: Number((qty * unitRefund).toFixed(2)),
            customerName: ret.customerName || 'Walk-in',
            saleNumber: ret.saleNumber || 'N/A',
            refundStatus: normalizedStatus,
          });
        });
      } else {
        rows.push({
          rowKey: `${ret.id}-summary`,
          returnId: ret.id,
          returnNumber: ret.returnNumber,
          productName: 'Returned Item',
          returnDate: ret.createdAt,
          quantity: 1,
          refundAmount: Number(ret.totalRefund || 0),
          customerName: ret.customerName || 'Walk-in',
          saleNumber: ret.saleNumber || 'N/A',
          refundStatus: normalizedStatus,
        });
      }
    }

    return rows;
  }, [uniqueReturns]);

  const filteredReturnHistoryRows = useMemo(() => {
    const q = returnSearchQuery.toLowerCase().trim();
    if (!q) return returnHistoryRows;
    return returnHistoryRows.filter(
      (row) =>
        row.productName.toLowerCase().includes(q) ||
        row.customerName.toLowerCase().includes(q) ||
        row.saleNumber.toLowerCase().includes(q) ||
        row.returnNumber.toLowerCase().includes(q)
    );
  }, [returnHistoryRows, returnSearchQuery]);

  // Filtered by search and category
  const displayedProducts = useMemo(() => {
    let list: Product[] = [];
    if (activeTab === 'all') list = products;
    else if (activeTab === 'low') list = lowStockProducts;
    else if (activeTab === 'out') list = outOfStockProducts;
    else if (activeTab === 'healthy') list = healthyStockProducts;

    return list.filter((p) => {
      const matchesCat = selectedCategory === 'all' || p.categoryId === selectedCategory;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q || 
        p.name.toLowerCase().includes(q) || 
        p.sku.toLowerCase().includes(q) || 
        (p.barcode && p.barcode.toLowerCase().includes(q));
      return matchesCat && matchesSearch;
    });
  }, [activeTab, products, lowStockProducts, outOfStockProducts, healthyStockProducts, selectedCategory, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Inventory Management</h2>
          <p className="text-xs text-slate-400">
            Real-time warehouse stock tracking, threshold alerts, and audit movements
          </p>
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className={`grid gap-3 ${canViewReturnSummary ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5' : 'grid-cols-2 lg:grid-cols-4'}`}>
        <div 
          onClick={() => setActiveTab('all')}
          className={`p-4 rounded-2xl border transition cursor-pointer ${
            activeTab === 'all' 
              ? 'bg-slate-800/90 border-indigo-500 shadow-md shadow-indigo-500/10' 
              : 'bg-slate-900 border-slate-800 hover:bg-slate-800/60'
          }`}
        >
          <div className="flex justify-between items-center mb-1 text-slate-400">
            <span className="text-[11px] uppercase font-semibold">Total Stock</span>
            <Boxes className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono">{totalUnits}</div>
          <span className="text-[11px] text-slate-400 font-medium">{products.length} Products Cataloged</span>
        </div>

        <div 
          onClick={() => setActiveTab('healthy')}
          className={`p-4 rounded-2xl border transition cursor-pointer ${
            activeTab === 'healthy' 
              ? 'bg-slate-800/90 border-emerald-500 shadow-md shadow-emerald-500/10' 
              : 'bg-slate-900 border-slate-800 hover:bg-slate-800/60'
          }`}
        >
          <div className="flex justify-between items-center mb-1 text-emerald-400">
            <span className="text-[11px] uppercase font-semibold">Healthy Stock</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="text-2xl font-bold text-emerald-400 font-mono">{healthyStockProducts.length}</div>
          <span className="text-[11px] text-slate-400 font-medium">Above Min Threshold</span>
        </div>

        <div 
          onClick={() => setActiveTab('low')}
          className={`p-4 rounded-2xl border transition cursor-pointer ${
            activeTab === 'low' 
              ? 'bg-slate-800/90 border-amber-500 shadow-md shadow-amber-500/10' 
              : 'bg-slate-900 border-slate-800 hover:bg-slate-800/60'
          }`}
        >
          <div className="flex justify-between items-center mb-1 text-amber-400">
            <span className="text-[11px] uppercase font-semibold">Low Stock</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="text-2xl font-bold text-amber-400 font-mono">{lowStockProducts.length}</div>
          <span className="text-[11px] text-slate-400 font-medium">Needs Reorder Soon</span>
        </div>

        <div 
          onClick={() => setActiveTab('out')}
          className={`p-4 rounded-2xl border transition cursor-pointer ${
            activeTab === 'out' 
              ? 'bg-slate-800/90 border-rose-500 shadow-md shadow-rose-500/10' 
              : 'bg-slate-900 border-slate-800 hover:bg-slate-800/60'
          }`}
        >
          <div className="flex justify-between items-center mb-1 text-rose-400">
            <span className="text-[11px] uppercase font-semibold">Out of Stock</span>
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div className="text-2xl font-bold text-rose-400 font-mono">{outOfStockProducts.length}</div>
          <span className="text-[11px] text-slate-400 font-medium">Zero Inventory Units</span>
        </div>

        {canViewReturnSummary && (
          <div
            onClick={() => setActiveTab('returns')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveTab('returns');
              }
            }}
            className={`p-4 rounded-2xl border transition cursor-pointer col-span-2 sm:col-span-1 ${
              activeTab === 'returns'
                ? 'bg-slate-800/90 border-cyan-500 shadow-md shadow-cyan-500/10'
                : 'bg-slate-900 border-slate-800 hover:bg-slate-800/60'
            }`}
          >
            <div className="flex justify-between items-center mb-1 text-cyan-400">
              <span className="text-[11px] uppercase font-semibold">RETURN &amp; REFUND</span>
              <RotateCcw className="w-4 h-4" />
            </div>
            <div className="text-2xl font-bold text-cyan-400 font-mono">{completedReturns.length}</div>
            <span className="text-[11px] text-slate-400 font-medium">
              {completedReturns.length === 1 ? 'Completed Return' : 'Completed Returns'}
            </span>
          </div>
        )}
      </div>

      {/* Main Tabs Navigation */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-3 flex-wrap gap-3">
        <div className="flex items-center gap-1.5 p-1 bg-slate-900 rounded-xl border border-slate-800 text-xs font-semibold flex-wrap">
          <button
            onClick={() => setActiveTab('all')}
            className={`px-3 py-1.5 rounded-lg transition ${
              activeTab === 'all' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            All Inventory ({products.length})
          </button>
          <button
            onClick={() => setActiveTab('healthy')}
            className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
              activeTab === 'healthy' ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Healthy ({healthyStockProducts.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('low')}
            className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
              activeTab === 'low' ? 'bg-amber-600 text-white shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            <span>Low Stock ({lowStockProducts.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('out')}
            className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
              activeTab === 'out' ? 'bg-rose-600 text-white shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-rose-400" />
            <span>Out of Stock ({outOfStockProducts.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('logs')}
            className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
              activeTab === 'logs' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Movement Logs ({stockLogs.length})</span>
          </button>
          {canViewReturnSummary && (
            <button
              onClick={() => setActiveTab('returns')}
              className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 ${
                activeTab === 'returns' ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Return &amp; Refund ({completedReturns.length})</span>
            </button>
          )}
        </div>

        {/* Filter inputs */}
        {activeTab === 'returns' && canViewReturnSummary ? (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search product, customer, invoice #..."
              value={returnSearchQuery}
              onChange={(e) => setReturnSearchQuery(e.target.value)}
              className="pl-9 pr-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white placeholder-slate-400 focus:outline-hidden focus:border-cyan-500 w-56 sm:w-64"
            />
          </div>
        ) : activeTab !== 'logs' ? (
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Filter items..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white placeholder-slate-400 focus:outline-hidden focus:border-indigo-500 w-44 sm:w-56"
              />
            </div>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-white focus:outline-hidden focus:border-indigo-500"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {/* Content depending on active tab */}
      {activeTab === 'returns' && canViewReturnSummary ? (
        /* Detailed Return & Refund History Panel */
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-cyan-400" />
                <span>Return &amp; Refund History</span>
              </h3>
              <p className="text-xs text-slate-400">
                Completed customer product returns, refund totals, and original invoice references
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <div className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-300">
                Completed Returns:{' '}
                <span className="font-mono font-bold text-cyan-400">{completedReturns.length}</span>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-300">
                Total Refunded:{' '}
                <span className="font-mono font-bold text-rose-400">
                  {formatCurrency(totalCompletedRefundAmount, currency)}
                </span>
              </div>
            </div>
          </div>

          {filteredReturnHistoryRows.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-xs">
              No return &amp; refund transactions found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-800/60 text-slate-400 font-semibold border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Product Name</th>
                    <th className="py-2.5 px-3">Return Date and Time</th>
                    <th className="py-2.5 px-3">Returned Quantity</th>
                    <th className="py-2.5 px-3">Refund Amount</th>
                    <th className="py-2.5 px-3">Customer Name</th>
                    <th className="py-2.5 px-3">Original Invoice Number</th>
                    <th className="py-2.5 px-3">Refund Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {filteredReturnHistoryRows.map((row) => (
                    <tr key={row.rowKey} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-3">
                        <div className="font-semibold text-white">{row.productName}</div>
                        <div className="text-[10px] font-mono text-slate-400">{row.returnNumber}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                        {new Date(row.returnDate).toLocaleString([], {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-mono font-semibold text-white">{row.quantity}</span>
                        {typeof row.restockStock === 'boolean' && (
                          <span
                            className={`ml-2 text-[9px] px-1.5 py-0.5 rounded ${
                              row.restockStock
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-rose-500/15 text-rose-400'
                            }`}
                          >
                            {row.restockStock ? 'Restocked' : 'Scrapped'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-rose-400">
                        {formatCurrency(row.refundAmount, currency)}
                      </td>
                      <td className="py-3 px-3 font-medium text-white">
                        {row.customerName}
                      </td>
                      <td className="py-3 px-3 font-mono text-indigo-300">
                        {row.saleNumber}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${
                            row.refundStatus === 'completed'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                              : row.refundStatus === 'failed'
                              ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                              : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                          }`}
                        >
                          {row.refundStatus === 'completed'
                            ? 'Completed'
                            : row.refundStatus === 'failed'
                            ? 'Failed'
                            : 'Cancelled'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeTab === 'logs' ? (
        /* Stock Movement Audit Log Table */
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-white text-base">Stock Movement Audit Trail</h3>
              <p className="text-xs text-slate-400">Complete immutable record of all inventory changes</p>
            </div>
          </div>

          {stockLogs.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-xs">
              No stock movements recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-800/60 text-slate-400 font-semibold border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Date &amp; Time</th>
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Prev Stock</th>
                    <th className="py-2.5 px-3">Change</th>
                    <th className="py-2.5 px-3">New Stock</th>
                    <th className="py-2.5 px-3">Reason / Ref</th>
                    <th className="py-2.5 px-3">Staff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {stockLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-white">
                        {log.productName}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                          log.type === 'sale' ? 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20' :
                          log.type === 'purchase' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                          log.type === 'return' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' :
                          'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}>
                          {log.type.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-400">
                        {log.previousStock}
                      </td>
                      <td className={`py-2.5 px-3 font-mono font-bold ${
                        log.change > 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}>
                        {log.change > 0 ? `+${log.change}` : log.change}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-white">
                        {log.newStock}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 max-w-xs truncate">
                        {log.reason}
                      </td>
                      <td className="py-2.5 px-3 text-slate-400">
                        {log.createdBy}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Inventory Table */
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800">
          {displayedProducts.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-xs">
              No products found in this category or stock view.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-800/60 text-slate-400 font-semibold border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Product Name</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Price (₹)</th>
                    <th className="py-2.5 px-3">Selling Price (₹)</th>
                    <th className="py-2.5 px-3">Stock Quantity</th>
                    <th className="py-2.5 px-3">Last Return Date</th>
                    {rolePerm.canAdjustStock && (
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {displayedProducts.map((p) => {
                    const isOut = p.stock === 0;
                    const isLow = !isOut && p.stock <= p.minStockAlert;
                    const productReturns = p.returnHistory || [];
                    const lastReturnDate = p.lastReturnDate || productReturns[0]?.returnDate;

                    return (
                      <tr key={p.id} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-lg bg-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                              {p.imageUrl ? (
                                <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                              ) : (
                                <Package className="w-4 h-4 text-slate-500" />
                              )}
                            </div>
                            <div className="font-semibold text-white">{p.name}</div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-300">
                          {p.categoryName || 'Uncategorized'}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-400">
                          {formatCurrency(p.costPrice, currency)}
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-white">
                          {formatCurrency(p.sellingPrice, currency)}
                        </td>
                        <td className="py-3 px-3">
                          <span className={`font-mono text-sm font-bold ${
                            isOut ? 'text-rose-500' : isLow ? 'text-amber-400' : 'text-emerald-400'
                          }`}>
                            {p.stock}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          {lastReturnDate ? (
                            <div className="space-y-1">
                              <div className="text-amber-300 font-medium whitespace-nowrap">
                                {new Date(lastReturnDate).toLocaleString([], {
                                  dateStyle: 'medium',
                                  timeStyle: 'short'
                                })}
                              </div>
                              {productReturns.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedProductForReturns(p)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/25 text-[10px] font-semibold transition"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>
                                    Return History ({productReturns.length})
                                  </span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        {rolePerm.canAdjustStock && (
                          <td className="py-3 px-3 text-right">
                            <button
                              onClick={() => setSelectedProductForAdjust(p)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-400 hover:text-indigo-300 border border-slate-700 text-xs font-semibold transition"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              <span>Adjust Stock</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {selectedProductForAdjust && (
        <StockAdjustModal
          product={selectedProductForAdjust}
          onClose={() => setSelectedProductForAdjust(null)}
        />
      )}

      {/* Product Return History Modal */}
      {selectedProductForReturns && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-800/40">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-white text-sm truncate">
                    Return History — {selectedProductForReturns.name}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {(selectedProductForReturns.returnHistory || []).length} recorded return(s)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProductForReturns(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                aria-label="Close return history"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              {(selectedProductForReturns.returnHistory || []).length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  No return history recorded for this product.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-800/60 text-slate-400 font-semibold border-b border-slate-800">
                      <tr>
                        <th className="py-2.5 px-3">Product Name</th>
                        <th className="py-2.5 px-3">Return #</th>
                        <th className="py-2.5 px-3">Quantity Returned</th>
                        <th className="py-2.5 px-3">Return Date</th>
                        <th className="py-2.5 px-3 text-right">Refund Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {(selectedProductForReturns.returnHistory || []).map((entry, idx) => (
                        <tr key={`${entry.returnId}-${idx}`} className="hover:bg-slate-800/40 transition">
                          <td className="py-2.5 px-3 font-semibold text-white">
                            {entry.productName || selectedProductForReturns.name}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-amber-400">
                            {entry.returnNumber}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-semibold text-white">
                            {entry.quantity}
                            <span
                              className={`ml-2 text-[9px] px-1.5 py-0.5 rounded ${
                                entry.restockStock
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : 'bg-rose-500/15 text-rose-400'
                              }`}
                            >
                              {entry.restockStock ? 'Restocked' : 'Scrapped'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                            {new Date(entry.returnDate).toLocaleString([], {
                              dateStyle: 'medium',
                              timeStyle: 'short'
                            })}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-400">
                            {formatCurrency(entry.refundAmount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
