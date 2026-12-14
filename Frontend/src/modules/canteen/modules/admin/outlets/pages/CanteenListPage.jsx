import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCanteens } from '../hooks/useCanteens';
import { PageHeader } from '../../../../components/common/PageHeader';
import { Button } from '../../../../components/common/Button';
import { CanteenSummaryCards } from '../components/CanteenSummaryCards';
import { CanteenFilters } from '../components/CanteenFilters';
import { CanteenTable } from '../components/CanteenTable';
import { Pagination } from '../../../../components/common/Pagination';
import { ConfirmationModal } from '../../../../components/common/ConfirmationModal';
import { PlusCircle } from 'lucide-react';
import { adminCanteenPath } from '../../../../utils/canteenPortalPaths';
import { useCampusContext } from '@/context/CampusContext';

const campusNameOf = (campus) => campus?.name || campus?.campusName || campus?.campusCode || '';
const campusIdOf = (campus) => campus?.id ?? campus?.campusId ?? '';

const outletMatchesCampus = (outlet, campus) => {
  if (!campus) return true;
  const selectedId = campusIdOf(campus);
  const outletCampusId = outlet.campusId ?? outlet.CampusId;
  if (selectedId && outletCampusId != null && String(outletCampusId) !== '') {
    return String(outletCampusId) === String(selectedId);
  }

  const outletCampus = typeof outlet.campus === 'object'
    ? campusNameOf(outlet.campus)
    : outlet.campus;
  return String(outletCampus || '').trim().toLowerCase() === campusNameOf(campus).trim().toLowerCase();
};

export const CanteenListPage = () => {
  const navigate = useNavigate();
  const { canteens, loading, toggleCanteenStatus, refreshCanteens } = useCanteens();
  const { campuses, activeCampuses, selectedCampus, selectedCampusId, setSelectedCampus } = useCampusContext();
  const campusOptions = activeCampuses.length > 0 ? activeCampuses : campuses;
  const selectedCampusKey = String(selectedCampusId || campusIdOf(selectedCampus) || '');
  const selectedCampusName = campusNameOf(selectedCampus);

  // Ensure latest list is loaded when navigating to outlets page
  useEffect(() => {
    if (refreshCanteens) {
      refreshCanteens();
    }
  }, [refreshCanteens]);

  // Search & Filters state
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('ALL');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  // Status toggle confirmation modal
  const [canteenToToggle, setCanteenToToggle] = useState(null);
  const [isToggling, setIsToggling] = useState(false);

  // The navbar campus is the scope for the outlet API and this list filter.
  const campusCanteens = useMemo(() => {
    if (!selectedCampus) return canteens;
    return canteens
      .filter(c => outletMatchesCampus(c, selectedCampus))
      .map(c => ({ ...c, campus: selectedCampusName || c.campus }));
  }, [canteens, selectedCampus, selectedCampusName]);

  // Filter canteens
  const filteredCanteens = useMemo(() => {
    return campusCanteens.filter(c => {
      // Search term
      if (searchTerm) {
        const query = searchTerm.toLowerCase();
        const matchesName = c.name?.toLowerCase().includes(query);
        const matchesCode = c.code?.toLowerCase().includes(query);
        const matchesCampus = c.campus?.toLowerCase().includes(query);
        const matchesLoc = c.location?.toLowerCase().includes(query);
        const matchesChef = c.assignedChef?.toLowerCase().includes(query);
        const matchesCashier = c.assignedCashier?.toLowerCase().includes(query);
        const matchesPhone = c.contactPhone?.toLowerCase().includes(query);
        const matchesEmail = c.contactEmail?.toLowerCase().includes(query);
        if (!matchesName && !matchesCode && !matchesCampus && !matchesLoc && !matchesChef && !matchesCashier && !matchesPhone && !matchesEmail) {
          return false;
        }
      }

      // Status filter
      if (selectedStatus !== 'ALL' && c.status !== selectedStatus) {
        return false;
      }

      return true;
    });
  }, [campusCanteens, searchTerm, selectedStatus]);

  // Sort canteens with recently added first (by createdAt or outletId descending)
  const sortedCanteens = useMemo(() => {
    return [...filteredCanteens].sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeA && timeB && timeA !== timeB) return timeB - timeA;
      return Number(b.outletId || b.id || 0) - Number(a.outletId || a.id || 0);
    });
  }, [filteredCanteens]);

  // Paginated records
  const paginatedCanteens = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedCanteens.slice(start, start + pageSize);
  }, [sortedCanteens, currentPage, pageSize]);

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedStatus('ALL');
    setCurrentPage(1);
  };

  const handleConfirmToggle = async () => {
    if (!canteenToToggle || isToggling) return;
    try {
      setIsToggling(true);
      await toggleCanteenStatus(canteenToToggle.id);
      setCanteenToToggle(null);
    } catch (err) {
      console.error('Failed to toggle canteen status:', err);
    } finally {
      setIsToggling(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Canteen & Outlet Management"
        description="Configure institutional dining halls, operating hours, operating days, and staff assignments across campuses."
        breadcrumbItems={[
          { label: 'Canteen Management' },
          { label: 'Canteen Outlets' }
        ]}
        actions={
          <Button
            variant="primary"
            icon={PlusCircle}
            onClick={() => navigate(adminCanteenPath('outlets/create'))}
          >
            Add Canteen Outlet
          </Button>
        }
      />

      {/* Summary KPI Cards */}
      <CanteenSummaryCards canteens={campusCanteens} />

      {/* Filter Bar */}
      <CanteenFilters
        searchTerm={searchTerm}
        onSearchChange={(val) => { setSearchTerm(val); setCurrentPage(1); }}
        campuses={campusOptions}
        selectedCampus={selectedCampusKey}
        onCampusChange={(val) => {
          const campus = campusOptions.find(c => String(campusIdOf(c)) === String(val));
          if (campus) setSelectedCampus(campus);
          setCurrentPage(1);
        }}
        selectedStatus={selectedStatus}
        onStatusChange={(val) => { setSelectedStatus(val); setCurrentPage(1); }}
        onReset={handleResetFilters}
      />

      {/* Canteen Data Table */}
      <CanteenTable
        canteens={paginatedCanteens}
        loading={loading}
        onToggleStatus={(canteen) => setCanteenToToggle(canteen)}
        footer={
          <Pagination
            currentPage={currentPage}
            totalItems={sortedCanteens.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
            pageSizeOptions={[5, 10, 20]}
          />
        }
      />

      {/* Status Toggle Confirmation Modal */}
      {canteenToToggle && (
        <ConfirmationModal
          isOpen={Boolean(canteenToToggle)}
          onClose={() => !isToggling && setCanteenToToggle(null)}
          onConfirm={handleConfirmToggle}
          loading={isToggling}
          title={canteenToToggle.status === 'Active' ? 'Deactivate Canteen Outlet' : 'Activate Canteen Outlet'}
          variant={canteenToToggle.status === 'Active' ? 'warning' : 'primary'}
          message={
            canteenToToggle.status === 'Active'
              ? `Are you sure you want to deactivate "${canteenToToggle.name}" (${canteenToToggle.code})? It will temporarily suspend active order acceptance and menu browsing for students and faculty.`
              : `Are you sure you want to activate "${canteenToToggle.name}" (${canteenToToggle.code})? It will re-open the outlet for active campus operations.`
          }
          confirmText={canteenToToggle.status === 'Active' ? 'Deactivate Outlet' : 'Activate Outlet'}
        />
      )}
    </div>
  );
};

export default CanteenListPage;

