import React, { useState, useEffect } from 'react';
import { Button } from '../../../../components/common/Button';
import { Modal } from '../../../../components/modals/Modal';
import { SearchableSelect } from './SearchableSelect';
import { IngredientMultiSelectDropdown } from './IngredientMultiSelectDropdown';
import { isValidEmailAddress, normalizeEmailAddress } from '../../../../../../utils/emailValidation';

export const SupplierModal = ({
  isOpen,
  onClose,
  loading = false,
  onAddSupplier,
  onSaveSupplier,
  initialData = null
}) => {
  const [formData, setFormData] = useState({
    name: '',
    contactPerson: '',
    email: '',
    phone: '',
    address: '',
    suppliedCategories: '',
    status: 'Active'
  });
  const [error, setError] = useState('');

  const isEdit = Boolean(initialData);

  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setFormData({
          name: initialData.name || initialData.contactPerson || '',
          contactPerson: initialData.contactPerson || initialData.name || '',
          email: initialData.email || '',
          phone: initialData.phone || '',
          address: initialData.address || '',
          suppliedCategories: initialData.suppliedCategories || '',
          status: initialData.status || 'Active'
        });
      } else {
        setFormData({
          name: '',
          contactPerson: '',
          email: '',
          phone: '',
          address: '',
          suppliedCategories: '',
          status: 'Active'
        });
      }
      setError('');
    }
  }, [initialData, isOpen]);

  const handleClose = () => {
    setFormData({
      name: '',
      contactPerson: '',
      email: '',
      phone: '',
      address: '',
      suppliedCategories: '',
      status: 'Active'
    });
    setError('');
    onClose();
  };

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.phone.trim()) {
      setError('Vendor name and contact phone are required.');
      return;
    }
    const cleanEmail = normalizeEmailAddress(formData.email);
    if (cleanEmail && !isValidEmailAddress(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    const payload = {
      ...formData,
      email: cleanEmail,
      status: formData.status || 'Active'
    };
    if (onSaveSupplier) {
      await onSaveSupplier(payload);
      handleClose();
    } else if (onAddSupplier) {
      await onAddSupplier(payload);
      handleClose();
    }
  };

  const fieldLabelStyle = {
    display: 'block',
    fontSize: '12px',
    fontWeight: 600,
    color: 'var(--text-primary)',
    marginBottom: '4px'
  };

  const inputStyle = {
    width: '100%',
    height: '34px',
    padding: '0 10px',
    fontSize: '12.5px',
    border: '1px solid var(--border-color)',
    borderRadius: 'var(--border-radius-md)',
    backgroundColor: 'var(--bg-surface)',
    color: 'var(--text-primary)',
    boxSizing: 'border-box'
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      respectNavbar
      maxWidth="480px"
      title={isEdit ? 'Edit Vendor / Supplier' : 'Register Vendor / Supplier'}
      subtitle={
        isEdit
          ? 'Update existing supplier fields and raw material mappings.'
          : 'Add a trusted kitchen raw material supplier.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} type="button" disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="supplier-modal-form" loading={loading}>
            {isEdit ? 'Save Changes' : 'Register Supplier'}
          </Button>
        </>
      }
    >
      <form
        id="supplier-modal-form"
        onSubmit={handleSubmit}
        noValidate
        style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
      >
        <div>
          <label style={fieldLabelStyle}>
            Company / Vendor Name *
          </label>
          <input
            type="text"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder="e.g. Amul Dairy Cooperative"
            style={inputStyle}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px' }}>
          <div>
            <label style={fieldLabelStyle}>
              Contact Person
            </label>
            <input
              type="text"
              value={formData.contactPerson}
              onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
              placeholder="e.g. Suresh Patel"
              style={inputStyle}
            />
          </div>

          <div>
            <label style={fieldLabelStyle}>
              Phone Number *
            </label>
            <input
              type="text"
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              placeholder="e.g. +91 98250 44332"
              style={inputStyle}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px' }}>
          <div>
            <label style={fieldLabelStyle}>
              Email Address
            </label>
            <input
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              placeholder="e.g. orders@supplier.com"
              style={inputStyle}
            />
          </div>

          <div>
            <label style={fieldLabelStyle}>
              Status *
            </label>
            <SearchableSelect
              options={['Active', 'Inactive']}
              value={formData.status}
              onChange={(val) => setFormData({ ...formData, status: val })}
              searchPlaceholder="Search status..."
            />
          </div>
        </div>

        <div>
          <label style={fieldLabelStyle}>
            Supplied Categories / Ingredients
          </label>
          <IngredientMultiSelectDropdown
            placeholder="Search or select supplied ingredients (e.g. Dairy, Milk, Rice...)"
            selected={formData.suppliedCategories ? formData.suppliedCategories.split(',').map(s => s.trim()).filter(Boolean) : []}
            onChange={(newSelected) => {
              setFormData(prev => ({
                ...prev,
                suppliedCategories: newSelected.join(', ')
              }));
            }}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            Physical Address / Warehouse
          </label>
          <textarea
            rows={2}
            value={formData.address}
            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
            placeholder="e.g. GIDC Industrial Estate, Anand, Gujarat"
            style={{
              width: '100%',
              padding: '7px 10px',
              fontSize: '12.5px',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius-md)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              resize: 'vertical',
              boxSizing: 'border-box'
            }}
          />
        </div>

        {error && <div style={{ fontSize: '11.5px', color: 'var(--color-danger)' }}>{error}</div>}
      </form>
    </Modal>
  );
};

export default SupplierModal;
