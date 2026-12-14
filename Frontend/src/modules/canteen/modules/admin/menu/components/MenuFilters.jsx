import React, { useState, useEffect } from 'react';
import { Search, RotateCcw } from 'lucide-react';
import { canteenService } from '../../outlets/services/canteenService';
import { categoryService } from '../../categories/services/categoryService';

export const MenuFilters = ({
  searchTerm = '',
  onSearchChange,
  selectedCategory = 'ALL',
  onCategoryChange,
  selectedFoodType = 'ALL',
  onFoodTypeChange,
  selectedOutlet = 'ALL',
  onOutletChange,
  selectedStatus = 'ALL',
  onStatusChange,
  onReset,
  staffMode = false,
  authorizedOutlets,
  isOutletLocked = false
}) => {
  const [outlets, setOutlets] = useState([]);
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    let isMounted = true;
    Promise.all([
      staffMode && Array.isArray(authorizedOutlets)
        ? Promise.resolve(authorizedOutlets)
        : canteenService.getAll().catch(() => []),
      categoryService.getAll().catch(() => [])
    ]).then(([outletsData, categoriesData]) => {
      if (isMounted) {
        const parsedOutlets = Array.isArray(outletsData) ? outletsData : (outletsData?.data || []);
        if (Array.isArray(parsedOutlets)) {
          const filtered = parsedOutlets.filter(o => {
            const oid = Number(o.outletId || o.id);
            const code = String(o.code || '').toUpperCase();
            const name = String(o.name || o.outletName || '').toLowerCase();
            return oid !== 4 && code !== 'WH-01' && !name.includes('warehouse');
          });
          setOutlets(filtered);
        }
        const parsedCategories = Array.isArray(categoriesData) ? categoriesData : (categoriesData?.data || []);
        if (Array.isArray(parsedCategories)) setCategories(parsedCategories);
      }
    });
    return () => { isMounted = false; };
  }, [staffMode, authorizedOutlets]);
  return (
    <div
      className="no-scrollbar"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderRadius: 'var(--border-radius-lg)',
        border: '1px solid var(--border-color)',
        padding: '10px 14px',
        marginBottom: '16px',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        flexWrap: 'nowrap',
        overflowX: 'auto',
        scrollbarWidth: 'none',
        msOverflowStyle: 'none',
        boxShadow: 'var(--shadow-xs)'
      }}
    >
      {/* Search Input */}
      <div style={{ position: 'relative', flex: '1 1 200px', minWidth: '160px' }}>
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search by item name or code..."
          style={{
            width: '100%',
            height: '34px',
            padding: '0 10px 0 30px',
            fontSize: '12.5px',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius-md)',
            backgroundColor: 'var(--bg-app)',
            color: 'var(--text-primary)',
            outline: 'none'
          }}
        />
        <Search
          size={14}
          style={{
            position: 'absolute',
            left: '9px',
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-muted)'
          }}
        />
      </div>

      {/* Category Dropdown */}
      <select
        value={selectedCategory}
        onChange={(e) => onCategoryChange(e.target.value)}
        style={{
          height: '34px',
          padding: '0 8px',
          fontSize: '12.5px',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius-md)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
          flexShrink: 0
        }}
      >
        <option value="ALL">All Categories</option>
        {categories
          .filter(c => String(c.status || '').toLowerCase() === 'active' || c.isActive === true)
          .map(c => (
            <option key={c.id || c.categoryId} value={c.name}>
              {c.name}
            </option>
          ))}
      </select>

      {/* Food Type */}
      <select
        value={selectedFoodType}
        onChange={(e) => onFoodTypeChange(e.target.value)}
        style={{
          height: '34px',
          padding: '0 8px',
          fontSize: '12.5px',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius-md)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
          flexShrink: 0
        }}
      >
        <option value="ALL">All Dietary Types</option>
        <option value="Veg">Pure Veg</option>
        <option value="Non-veg">Non-Veg</option>
        <option value="Egg">Egg</option>
        <option value="Others">Others</option>
      </select>

      {/* Outlet */}
      <select
        value={selectedOutlet}
        onChange={(e) => onOutletChange(e.target.value)}
        disabled={Boolean(staffMode && isOutletLocked)}
        aria-label="Filter by outlet"
        style={{
          height: '34px',
          padding: '0 8px',
          fontSize: '12.5px',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius-md)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
          flexShrink: 0,
          opacity: staffMode && isOutletLocked ? 0.85 : 1,
          cursor: staffMode && isOutletLocked ? 'not-allowed' : 'pointer'
        }}
      >
        {!(staffMode && isOutletLocked) && (
          <option value="ALL">{staffMode ? 'All Authorized Outlets' : 'All Outlets'}</option>
        )}
        {outlets.map(out => (
          <option key={out.outletId || out.id} value={out.outletId || out.id}>
            {out.name}
          </option>
        ))}
      </select>

      {/* Status */}
      <select
        value={selectedStatus}
        onChange={(e) => onStatusChange(e.target.value)}
        style={{
          height: '34px',
          padding: '0 8px',
          fontSize: '12.5px',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius-md)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
          flexShrink: 0
        }}
      >
        <option value="ALL">All Statuses</option>
        <option value="Active">Active</option>
        <option value="Inactive">Inactive</option>
      </select>

      {/* Reset button - Icon Only */}
      <button
        type="button"
        onClick={onReset}
        title="Reset all filters"
        aria-label="Reset all filters"
        style={{
          width: '34px',
          height: '34px',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius-md)',
          backgroundColor: 'var(--bg-surface)',
          color: 'var(--text-secondary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          flexShrink: 0,
          transition: 'all var(--transition-fast)'
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = 'var(--bg-muted)';
          e.currentTarget.style.color = 'var(--color-accent)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = 'var(--bg-surface)';
          e.currentTarget.style.color = 'var(--text-secondary)';
        }}
      >
        <RotateCcw size={14} />
      </button>
    </div>
  );
};

export default MenuFilters;

