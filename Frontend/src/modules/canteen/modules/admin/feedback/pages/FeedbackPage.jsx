import React, { useState, useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
import { PageHeader } from '../../../../components/common/PageHeader';
import { Button } from '../../../../components/common/Button';
import { Pagination } from '../../../../components/common/Pagination';
import { useFeedback } from '../hooks/useFeedback';
import { FeedbackFilters } from '../components/FeedbackFilters';
import { FeedbackTable } from '../components/FeedbackTable';
import { FeedbackDetailsModal } from '../components/FeedbackDetailsModal';
import { useCanteens } from '../../outlets/hooks/useCanteens';

export const FeedbackPage = () => {
  const { selectedOutlet, selectedOutletObj } = useCanteens();
  const {
    feedbackList,
    loading,
    resolveTicket,
    refreshFeedback
  } = useFeedback(selectedOutlet);

  // Filters state
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedRating, setSelectedRating] = useState('ALL');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  // Modal state
  const [activeTicket, setActiveTicket] = useState(null);

  // Filtered feedback - depends strictly on navbar selectedOutlet and sorted with most recent on top
  const filteredFeedback = useMemo(() => {
    return feedbackList
      .filter(item => {
        if (searchTerm) {
          const q = searchTerm.toLowerCase();
          const matchesId = String(item.id ?? '').toLowerCase().includes(q);
          const matchesName = item.customerName?.toLowerCase().includes(q);
          const matchesComments = item.comments?.toLowerCase().includes(q);
          const matchesCategory = item.complaintCategory?.toLowerCase().includes(q);
          const matchesOrder = String(item.orderToken ?? '').toLowerCase().includes(q) || String(item.orderId ?? '').toLowerCase().includes(q);
          if (!matchesId && !matchesName && !matchesComments && !matchesCategory && !matchesOrder) return false;
        }
        if (selectedCategory !== 'ALL' && item.complaintCategory !== selectedCategory) return false;
        if (selectedStatus !== 'ALL' && item.status !== selectedStatus) return false;
        if (selectedRating !== 'ALL' && String(item.rating) !== selectedRating) return false;
        if (selectedOutlet !== 'ALL') {
          const itemOutletId = item.outletId ?? item.canteenId ?? null;
          if (itemOutletId !== null && itemOutletId !== undefined && itemOutletId !== '') {
            if (String(itemOutletId) !== String(selectedOutlet)) return false;
          } else {
            const matchesName = selectedOutletObj && item.outletName &&
              item.outletName.trim().toLowerCase() === selectedOutletObj.name.trim().toLowerCase();
            if (!matchesName) return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const timeA = new Date(a.createdAt || a.date || 0).getTime();
        const timeB = new Date(b.createdAt || b.date || 0).getTime();
        return timeB - timeA;
      });
  }, [feedbackList, searchTerm, selectedCategory, selectedStatus, selectedRating, selectedOutlet, selectedOutletObj]);

  // Paginated records
  const paginatedFeedback = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredFeedback.slice(start, start + pageSize);
  }, [filteredFeedback, currentPage, pageSize]);

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedCategory('ALL');
    setSelectedStatus('ALL');
    setSelectedRating('ALL');
    setCurrentPage(1);
  };

  return (
    <div>
      <PageHeader
        title="Customer Feedback & Reviews Management"
        description="Review student and faculty dining satisfaction ratings, investigate food quality or delay feedback, and log institutional corrective actions."
        breadcrumbItems={[
          { label: 'Admin' },
          { label: 'Feedback & Reviews' }
        ]}
        actions={
          <Button
            variant="secondary"
            icon={RefreshCw}
            onClick={refreshFeedback}
            loading={loading}
          >
            Refresh Tickets
          </Button>
        }
      />

      {/* Filter Toolbar */}
      <FeedbackFilters
        searchTerm={searchTerm}
        onSearchChange={(v) => { setSearchTerm(v); setCurrentPage(1); }}
        selectedCategory={selectedCategory}
        onCategoryChange={(v) => { setSelectedCategory(v); setCurrentPage(1); }}
        selectedStatus={selectedStatus}
        onStatusChange={(v) => { setSelectedStatus(v); setCurrentPage(1); }}
        selectedRating={selectedRating}
        onRatingChange={(v) => { setSelectedRating(v); setCurrentPage(1); }}
        onReset={handleResetFilters}
      />

      {/* Feedback Table */}
      <FeedbackTable
        feedbackList={paginatedFeedback}
        loading={loading}
        onViewDetails={(t) => setActiveTicket(t)}
        footer={
          <Pagination
            currentPage={currentPage}
            totalItems={filteredFeedback.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(sz) => { setPageSize(sz); setCurrentPage(1); }}
            pageSizeOptions={[5, 10, 20]}
          />
        }
      />

      {/* Details & Resolution Modal */}
      <FeedbackDetailsModal
        isOpen={Boolean(activeTicket)}
        onClose={() => setActiveTicket(null)}
        ticket={activeTicket}
        onResolve={resolveTicket}
      />
    </div>
  );
};

export default FeedbackPage;
