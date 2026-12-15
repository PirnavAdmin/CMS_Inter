import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { Button } from '../../../components/common/Button';
import { useAuth } from '../../../app/providers/AuthProvider';
import { DataTable } from '../../../components/tables/DataTable';
import { useCanteens } from '../../admin/outlets/hooks/useCanteens';
import { useAcademicContext } from '@/context/AcademicContext.jsx';
import CashierReportFilters from '../components/CashierReportFilters';
import { ReportSummaryHeader } from '../../admin/reports/components/ReportSummaryHeader';
import { ReportPrintPreviewModal } from '../../admin/reports/components/ReportPrintPreviewModal';
import { REPORT_OPTIONS } from '../../admin/reports/constants/reportConstants';
import { reportService } from '../../admin/reports/services/reportService';
import { orderService } from '../../admin/orders/services/orderService';
import { exportToExcel } from '../../admin/reports/utils/exportUtils';
import { getIstDateString, isSameIstDate, isYesterdayIST, isWithinDaysIST } from '../../../utils/formatters';

/**
 * Cashier reporting deliberately reuses the shared reports data pipeline.
 * Server-side outlet/campus authorization remains the source of truth.
 */
export default function CashierReportsPage() {
  const { user } = useAuth();
  const { selectedAcademicYear } = useAcademicContext?.() || {};
  const { selectedCampus, canteens, myAssignedOutlet, myAssignedOutletLoaded } = useCanteens();
  const [selectedReport, setSelectedReport] = useState('sales_summary');
  const [selectedDateRange, setSelectedDateRange] = useState('today');
  const [selectedPayment, setSelectedPayment] = useState('ALL');
  const [orderStatusFilter, setOrderStatusFilter] = useState('ALL');
  const [printOpen, setPrintOpen] = useState(false);

  const assignedOutlet = useMemo(() => {
    if (myAssignedOutletLoaded) {
      const oid = myAssignedOutlet?.outletId ?? myAssignedOutlet?.id;
      return oid != null ? String(oid) : '';
    }
    if (user?.outletId) return String(user.outletId);
    const current = canteens?.[0];
    return current ? String(current.outletId || current.id) : '';
  }, [myAssignedOutletLoaded, myAssignedOutlet, user?.outletId, canteens]);

  const academicYearId = selectedAcademicYear?.id ?? selectedAcademicYear?.academicYearId ?? null;

  const { reportData, rawOrders, loading, error, refreshReport } = useCashierReportData(selectedReport, {
    outlet: assignedOutlet,
    dateRange: selectedDateRange,
    payment: selectedPayment,
    campus: selectedCampus,
    academicYearId,
  });
  const config = REPORT_OPTIONS.find(item => item.id === selectedReport) || REPORT_OPTIONS[0];
  const outletName = useMemo(() => {
    return (
      myAssignedOutlet?.name ||
      myAssignedOutlet?.outletName ||
      user?.outletName ||
      canteens?.find(item => String(item.outletId || item.id) === String(assignedOutlet))?.name ||
      'No Outlet'
    );
  }, [myAssignedOutlet, user?.outletName, assignedOutlet, canteens]);

  const scopedOrders = useMemo(() => {
    const todayIst = getIstDateString(new Date());
    const [curYear, curMonth] = todayIst.split('-').map(Number);

    return (Array.isArray(rawOrders) ? rawOrders : []).filter((o) => {
      const ordDate = o?.orderDate || o?.createdAt || o?.date;
      if (!ordDate) return false;
      const ordIst = getIstDateString(ordDate);
      if (!ordIst) return false;

      if (selectedDateRange === 'today' && !isSameIstDate(ordDate)) return false;
      else if (selectedDateRange === 'yesterday' && !isYesterdayIST(ordDate)) return false;
      else if (selectedDateRange === 'last_7_days' && !isWithinDaysIST(ordDate, 7)) return false;
      else if (selectedDateRange === 'month_to_date') {
        const [y, m] = ordIst.split('-').map(Number);
        if (y !== curYear || m !== curMonth) return false;
      } else if (selectedDateRange === 'quarter_to_date') {
        if (!isWithinDaysIST(ordDate, 90)) return false;
      }

      if (selectedPayment !== 'ALL') {
        const payMethod = String(o?.payment?.method || o?.paymentMethod || '').toLowerCase();
        if (!payMethod.includes(String(selectedPayment).toLowerCase())) return false;
      }
      return true;
    });
  }, [rawOrders, selectedDateRange, selectedPayment]);

  const statusBuckets = useMemo(() => {
    const completed = [];
    const refunded = [];
    const cancelled = [];

    scopedOrders.forEach((o) => {
      const status = String(o?.status || '').trim().toLowerCase();
      const payStatus = String(o?.payment?.status || o?.paymentStatus || '').trim().toLowerCase();
      if (status.includes('refund') || payStatus.includes('refund')) {
        refunded.push(o);
      } else if (status.includes('cancel') || status.includes('void')) {
        cancelled.push(o);
      } else if (status.includes('collect') || status.includes('complet')) {
        completed.push(o);
      }
    });

    return {
      ALL: scopedOrders,
      COMPLETED: completed,
      REFUNDED: refunded,
      CANCELLED: cancelled,
    };
  }, [scopedOrders]);

  const displayReportData = useMemo(() => {
    if (!reportData) return null;
    const activeOrders = statusBuckets[orderStatusFilter] || statusBuckets.ALL;

    if (selectedReport === 'sales_summary') {
      if (orderStatusFilter === 'ALL') {
        const totalAllOrders = activeOrders.length;
        const ordersByDate = new Map();
        activeOrders.forEach((o) => {
          const dStr = getIstDateString(o?.orderDate || o?.createdAt || o?.date);
          if (dStr) ordersByDate.set(dStr, (ordersByDate.get(dStr) || 0) + 1);
        });
        return {
          ...reportData,
          summaryMetrics: {
            ...(reportData.summaryMetrics || {}),
            totalOrders: totalAllOrders,
          },
          rows: Array.isArray(reportData.rows)
            ? reportData.rows.map((r) => ({
                ...r,
                orders: ordersByDate.get(String(r.date)) ?? r.orders,
              }))
            : [],
        };
      }

      const grouped = new Map();
      let grossTotal = 0;
      let taxTotal = 0;
      let netTotal = 0;

      activeOrders.forEach((o) => {
        const dStr = getIstDateString(o?.orderDate || o?.createdAt || o?.date) || '—';
        const net = Number(o?.totalAmount ?? o?.total ?? 0) || 0;
        const tax = Number(o?.taxAmount ?? 0) || 0;
        const gross = Number(o?.subtotal ?? (net - tax)) || 0;
        grossTotal += gross;
        taxTotal += tax;
        netTotal += net;

        if (!grouped.has(dStr)) {
          grouped.set(dStr, { date: dStr, outlet: outletName, orders: 0, grossSales: 0, tax: 0, netSales: 0 });
        }
        const entry = grouped.get(dStr);
        entry.orders += 1;
        entry.grossSales = Math.round((entry.grossSales + gross) * 100) / 100;
        entry.tax = Math.round((entry.tax + tax) * 100) / 100;
        entry.netSales = Math.round((entry.netSales + net) * 100) / 100;
      });

      return {
        ...reportData,
        summaryMetrics: {
          totalOrders: activeOrders.length,
          grossSales: Math.round(grossTotal * 100) / 100,
          taxCollected: Math.round(taxTotal * 100) / 100,
          netSales: Math.round(netTotal * 100) / 100,
        },
        rows: [...grouped.values()],
      };
    }

    if (orderStatusFilter === 'ALL') {
      return {
        ...reportData,
        summaryMetrics: reportData.summaryMetrics
          ? { ...reportData.summaryMetrics, totalOrders: activeOrders.length }
          : reportData.summaryMetrics,
      };
    }

    const filteredRows = Array.isArray(reportData.rows)
      ? reportData.rows.filter((r) => {
          const st = String(r?.status || '').trim().toLowerCase();
          if (!st) return true;
          if (orderStatusFilter === 'COMPLETED') return st.includes('collect') || st.includes('complet');
          if (orderStatusFilter === 'REFUNDED') return st.includes('refund');
          if (orderStatusFilter === 'CANCELLED') return st.includes('cancel') || st.includes('void');
          return true;
        })
      : [];

    return {
      ...reportData,
      summaryMetrics: reportData.summaryMetrics
        ? { ...reportData.summaryMetrics, totalOrders: activeOrders.length }
        : reportData.summaryMetrics,
      rows: filteredRows,
    };
  }, [reportData, statusBuckets, orderStatusFilter, selectedReport, outletName]);

  const exportReport = () => displayReportData && exportToExcel(`Cashier_Report_${selectedReport}`, displayReportData.columns, displayReportData.rows);

  return <div>
    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:'16px', flexWrap:'wrap', marginBottom:'18px' }}>
      <div><h1 style={{ margin:0, color:'var(--text-primary)', fontSize:'26px', lineHeight:1.2 }}>Reports &amp; Financial Analytics</h1><p style={{ margin:'5px 0 0', color:'var(--text-secondary)', fontSize:'14px' }}>Authorized cashier collections and outlet performance.</p></div>
      <div style={{ display:'flex', gap:'8px' }}><Button variant="secondary" icon={FileSpreadsheet} onClick={exportReport} disabled={!displayReportData}>Excel</Button><Button variant="primary" icon={Printer} onClick={() => setPrintOpen(true)} disabled={!displayReportData}>Print / PDF</Button></div>
    </div>
    <CashierReportFilters selectedReport={selectedReport} onReportChange={setSelectedReport} campusName={selectedCampus || 'Main Campus'} outletName={outletName} selectedDateRange={selectedDateRange} onDateRangeChange={setSelectedDateRange} selectedPayment={selectedPayment} onPaymentChange={setSelectedPayment}/>
    {error && <div style={{ marginBottom:'16px', padding:'12px 14px', border:'1px solid var(--color-danger-border)', background:'var(--color-danger-bg)', color:'var(--color-danger-text)', borderRadius:'var(--border-radius-md)', display:'flex', justifyContent:'space-between', gap:'12px', alignItems:'center', fontSize:'13px' }}><span>Unable to load the report for these filters.</span><Button variant="secondary" onClick={refreshReport}>Retry</Button></div>}
    {displayReportData?.summaryMetrics && <ReportSummaryHeader metrics={displayReportData.summaryMetrics}/>} 
    <section style={{ background:'var(--bg-surface)', border:'1px solid var(--border-color)', borderRadius:'var(--border-radius-lg)', overflow:'hidden', boxShadow:'var(--shadow-xs)' }}>
      <div style={{ padding:'12px 18px', borderBottom:'1px solid var(--border-color)', display:'flex', justifyContent:'space-between', alignItems:'center', gap:'12px', flexWrap:'wrap' }}>
        <h2 style={{ fontSize:'16px', margin:0, color:'var(--text-primary)' }}>{config.label}</h2>
        <div style={{ display:'flex', alignItems:'center', gap:'12px', flexWrap:'wrap' }}>
          <select
            value={orderStatusFilter}
            onChange={(e) => setOrderStatusFilter(e.target.value)}
            aria-label="Filter total orders by status"
            style={{
              height: '32px',
              padding: '0 10px',
              fontSize: '12.5px',
              fontWeight: 600,
              borderRadius: 'var(--border-radius-md)',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-app)',
              color: 'var(--text-primary)',
              cursor: 'pointer'
            }}
          >
            <option value="ALL">All Orders ({statusBuckets.ALL.length})</option>
            <option value="COMPLETED">Completed ({statusBuckets.COMPLETED.length})</option>
            <option value="REFUNDED">Refunded ({statusBuckets.REFUNDED.length})</option>
            <option value="CANCELLED">Cancelled ({statusBuckets.CANCELLED.length})</option>
          </select>
          <span style={{ fontSize:'12px', color:'var(--text-secondary)' }}>Total Records: <b>{displayReportData?.rows?.length || 0}</b></span>
        </div>
      </div>
      <DataTable columns={displayReportData?.columns || []} data={displayReportData?.rows || []} loading={loading} style={{ border:'none', borderRadius:0, boxShadow:'none' }}/>
      {!loading && !error && (!displayReportData?.rows || displayReportData.rows.length===0) && <div style={{ padding:'28px', textAlign:'center', color:'var(--text-muted)', fontSize:'13px' }}>No records match the current report filters.</div>}
    </section>
    <ReportPrintPreviewModal isOpen={printOpen} onClose={() => setPrintOpen(false)} reportConfig={config} reportData={displayReportData} campus={selectedCampus || 'Main Campus'} outletName={outletName} dateRange={selectedDateRange} paymentMethod={selectedPayment}/>
  </div>;
}

function useCashierReportData(reportType, filters) {
  const [reportData, setReportData] = useState(null);
  const [rawOrders, setRawOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const load = async () => {
    if (!filters.outlet) {
      setReportData(null);
      setRawOrders([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const orderParams = {
        outletId: Number(filters.outlet),
        ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
      };
      const [repRes, ordRes] = await Promise.all([
        reportService.getReportData(reportType, filters),
        orderService.getAll(orderParams).catch(() => []),
      ]);
      setReportData(repRes);
      setRawOrders(Array.isArray(ordRes) ? ordRes : (ordRes?.data || []));
    } catch (err) {
      setError(err?.message || 'Unable to load report data.');
      setReportData(null);
      setRawOrders([]);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [reportType, filters.outlet, filters.dateRange, filters.payment, filters.campus, filters.academicYearId]);
  return { reportData, rawOrders, loading, error, refreshReport: load };
}
