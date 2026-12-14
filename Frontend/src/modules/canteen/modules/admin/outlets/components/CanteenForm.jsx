import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { FormInput } from '../../../../components/forms/FormInput';
import { FormSelect } from '../../../../components/forms/FormSelect';
import { TimeInput } from '../../../../components/forms/TimeInput';
import { WorkingDaysSelector } from '../../../../components/forms/WorkingDaysSelector';
import { Button } from '../../../../components/common/Button';
import { useCanteens } from '../hooks/useCanteens';
import { useCampusContext } from '@/context/CampusContext';
import { canteenService } from '../services/canteenService';
import { validateCanteenForm, findChefConflictOutlet, findCashierConflictOutlet } from '../utils/canteenValidators';
import { Save, Building, MapPin, Phone, Mail, Hash, ShieldCheck, Clock, FileCheck, Users } from 'lucide-react';
import { adminCanteenPath } from '../../../../utils/canteenPortalPaths';

const EMPTY_INITIAL_VALUES = {};

export const CanteenForm = ({
  initialValues = EMPTY_INITIAL_VALUES,
  onSubmit,
  isEdit = false,
  allCanteens = []
}) => {
  const navigate = useNavigate();
  const { selectedCampus: selectedCanteenCampus, setSelectedCampus: setSelectedCanteenCampus } = useCanteens();
  const {
    campuses,
    activeCampuses,
    selectedCampus: navbarCampus,
    setSelectedCampus: setNavbarCampus
  } = useCampusContext();
  const campusOptions = activeCampuses.length > 0 ? activeCampuses : campuses;
  const campusName = (campus) => campus?.name || campus?.campusName || campus?.campusCode || '';
  const campusSelectOptions = campusOptions.map(campus => ({
    value: campusName(campus),
    label: campusName(campus)
  })).filter(option => option.value);
  const navbarCampusId = navbarCampus?.id ?? navbarCampus?.campusId;

  const [formData, setFormData] = useState({
    name: '',
    code: '',
    campus: campusName(navbarCampus) || selectedCanteenCampus || '',
    location: '',
    contactPhone: '',
    contactEmail: '',
    fssaiLicenseNumber: '',
    fssaiValidTill: '',
    assignedChef: '',
    assignedCashier: '',
    openingTime: '08:00',
    closingTime: '20:00',
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    status: 'Active',
    isOrderAcceptanceEnabled: true
  });

  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [canteenStaffList, setCanteenStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setStaffLoading(true);
    canteenService.getStaffOptions()
      .then((list) => {
        if (active) {
          setCanteenStaffList(Array.isArray(list) ? list : []);
        }
      })
      .catch((err) => {
        console.warn('Failed to load CMS canteen staff options:', err);
        if (active) {
          setCanteenStaffList([]);
        }
      })
      .finally(() => {
        if (active) setStaffLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedCampusObj = React.useMemo(() => {
    const target = String(formData.campus || '').trim().toLowerCase();
    if (!target) return null;
    return campusOptions.find((c) => {
      const names = [c?.name, c?.campusName, c?.campusCode]
        .filter(Boolean)
        .map((n) => String(n).trim().toLowerCase());
      return names.includes(target);
    }) || null;
  }, [campusOptions, formData.campus]);

  const matchesSelectedCampus = React.useCallback((staff) => {
    const targetCampusName = String(formData.campus || '').trim().toLowerCase();
    if (!targetCampusName) return true;

    const staffCampusIds = [
      staff?.campusId,
      ...(Array.isArray(staff?.assignedCampusIds) ? staff.assignedCampusIds : []),
      ...(Array.isArray(staff?.assignedCampuses)
        ? staff.assignedCampuses.map((c) => c?.id ?? c?.campusId)
        : []),
    ]
      .filter((v) => v != null && v !== '')
      .map((v) => String(v));

    const staffCampusNames = [
      staff?.campusName,
      staff?.campus,
      staff?.campusCode,
      ...(Array.isArray(staff?.assignedCampuses)
        ? staff.assignedCampuses.flatMap((c) => [c?.name, c?.campusName, c?.code, c?.campusCode])
        : []),
    ]
      .filter(Boolean)
      .map((v) => String(v).trim().toLowerCase());

    // If the API payload does not include campus metadata for this staff member, don't hide them
    if (staffCampusIds.length === 0 && staffCampusNames.length === 0) return true;

    const selectedId = selectedCampusObj?.id ?? selectedCampusObj?.campusId;
    if (selectedId != null && staffCampusIds.includes(String(selectedId))) return true;

    const candidateNames = [
      targetCampusName,
      selectedCampusObj?.name,
      selectedCampusObj?.campusName,
      selectedCampusObj?.campusCode,
    ]
      .filter(Boolean)
      .map((v) => String(v).trim().toLowerCase());

    return candidateNames.some((n) => staffCampusNames.includes(n));
  }, [formData.campus, selectedCampusObj]);

  const isStaffAssignedElsewhere = React.useCallback((staff) => {
    const assignedId = staff?.assignedOutletId ?? staff?.outletId ?? staff?.canteenId;
    if (assignedId != null && assignedId !== '') {
      if (initialValues?.id == null || String(assignedId) !== String(initialValues.id)) {
        return true;
      }
    }
    if (staff?.assignedOutlet) {
      const outletId = staff.assignedOutlet?.id ?? staff.assignedOutlet?.outletId;
      if (outletId == null || initialValues?.id == null || String(outletId) !== String(initialValues.id)) {
        return true;
      }
    }
    return false;
  }, [initialValues?.id]);

  const chefOptions = React.useMemo(() => {
    const list = canteenStaffList
      .filter((s) => {
        if (s.staffCategory !== 'Chef') return false;
        if (!matchesSelectedCampus(s)) return false;
        if (isStaffAssignedElsewhere(s)) return false;
        const val = s.displayLabel || s.fullName;
        if (findChefConflictOutlet(val, allCanteens, initialValues?.id)) return false;
        return true;
      })
      .map((s) => {
        const val = s.displayLabel || s.fullName;
        return { value: val, label: val };
      });
    const cur = formData.assignedChef;
    if (cur && !list.some(o => o.value === cur)) {
      list.push({ value: cur, label: cur });
    }
    return list;
  }, [canteenStaffList, formData.assignedChef, allCanteens, initialValues?.id, matchesSelectedCampus, isStaffAssignedElsewhere]);

  const cashierOptions = React.useMemo(() => {
    const list = canteenStaffList
      .filter((s) => {
        if (s.staffCategory !== 'Cashier') return false;
        if (!matchesSelectedCampus(s)) return false;
        if (isStaffAssignedElsewhere(s)) return false;
        const val = s.displayLabel || s.fullName;
        if (findCashierConflictOutlet(val, allCanteens, initialValues?.id)) return false;
        return true;
      })
      .map((s) => {
        const val = s.displayLabel || s.fullName;
        return { value: val, label: val };
      });
    const cur = formData.assignedCashier;
    if (cur && !list.some(o => o.value === cur)) {
      list.push({ value: cur, label: cur });
    }
    return list;
  }, [canteenStaffList, formData.assignedCashier, allCanteens, initialValues?.id, matchesSelectedCampus, isStaffAssignedElsewhere]);

  const initializedOutletIdRef = useRef(null);

  useEffect(() => {
    if (initialValues && Object.keys(initialValues).length > 0) {
      const targetId = String(initialValues.id ?? initialValues.outletId ?? '');
      if (isEdit && targetId && initializedOutletIdRef.current === targetId) {
        return;
      }
      initializedOutletIdRef.current = targetId;

      const chefFromStaff = initialValues.assignedStaff?.find(s => /chef|cook|kitchen/i.test(s.role))?.name;
      const cashierFromStaff = initialValues.assignedStaff?.find(s => /cashier|billing/i.test(s.role))?.name;

      setFormData({
        name: initialValues.name || '',
        code: initialValues.code || '',
        campus: (initialValues.campusId != null && String(initialValues.campusId) === String(navbarCampusId)
          ? campusName(navbarCampus)
          : initialValues.campus) || campusName(navbarCampus) || selectedCanteenCampus || '',
        location: initialValues.location || '',
        contactPhone: initialValues.contactPhone || initialValues.contactNumber || '',
        contactEmail: initialValues.contactEmail || '',
        fssaiLicenseNumber: initialValues.fssaiLicenseNumber || initialValues.fssaiLicenseNo || '',
        fssaiValidTill: initialValues.fssaiValidTill ? String(initialValues.fssaiValidTill).split('T')[0] : '',
        assignedChef: initialValues.assignedChef || initialValues.chef || chefFromStaff || '',
        assignedCashier: initialValues.assignedCashier || initialValues.cashier || cashierFromStaff || '',
        openingTime: initialValues.openingTime || '08:00',
        closingTime: initialValues.closingTime || '20:00',
        workingDays: initialValues.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        status: initialValues.status || 'Active',
        isOrderAcceptanceEnabled: initialValues.isOrderAcceptanceEnabled ?? true
      });
      if (initialValues.campus && initialValues.campus !== selectedCanteenCampus) {
        setSelectedCanteenCampus(initialValues.campus);
      }
    } else if (!isEdit && (navbarCampus || selectedCanteenCampus)) {
      const activeCampusName = campusName(navbarCampus) || selectedCanteenCampus;
      setFormData(prev => {
        if (prev.campus === activeCampusName) return prev;
        return { ...prev, campus: activeCampusName };
      });
    }
  }, [initialValues, isEdit, navbarCampus, navbarCampusId, selectedCanteenCampus, setSelectedCanteenCampus]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));

    if (name === 'campus' && value) {
      setSelectedCanteenCampus(value);
      const campus = campusOptions.find(option => campusName(option) === value);
      if (campus) setNavbarCampus(campus);
    }

    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: null }));
    }
  };

  const handleWorkingDaysChange = (days) => {
    setFormData(prev => ({ ...prev, workingDays: days }));
    if (errors.workingDays) {
      setErrors(prev => ({ ...prev, workingDays: null }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validation = validateCanteenForm(formData, allCanteens, initialValues?.id);

    if (!validation.isValid) {
      setErrors(validation.errors);
      return;
    }

    try {
      setIsSubmitting(true);
      await onSubmit(formData);
    } catch (err) {
      console.error('Submission failed:', err);
      const msg = err?.message || 'Failed to save canteen outlet.';
      if (/chef/i.test(msg)) {
        setErrors(prev => ({ ...prev, assignedChef: msg }));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(adminCanteenPath('outlets'));
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div style={{
        backgroundColor: 'var(--bg-surface)',
        borderRadius: 'var(--border-radius-lg)',
        border: '1px solid var(--border-color)',
        padding: '16px 20px',
        boxShadow: 'var(--shadow-xs)'
      }}>
        {/* Section 1: Basic Information */}
        <div style={{ marginBottom: '14px' }}>
          <h3 style={{
            fontSize: '13.5px',
            fontWeight: 600,
            color: 'var(--text-primary)',
            paddingBottom: '6px',
            borderBottom: '1px solid var(--border-color)',
            marginBottom: '10px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <Building size={16} style={{ color: 'var(--color-accent)' }} />
            Outlet Identity & Location
          </h3>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '10px 14px'
          }}>
            <FormInput
              label="Canteen / Outlet Name"
              name="name"
              value={formData.name}
              onChange={handleChange}
              placeholder="e.g. Central University Food Court"
              required
              error={errors.name}
              style={{ marginBottom: 0 }}
            />

            <FormInput
              label="Canteen Code"
              name="code"
              value={formData.code}
              onChange={(e) => {
                setFormData(prev => ({ ...prev, code: e.target.value.toUpperCase() }));
                if (errors.code) setErrors(prev => ({ ...prev, code: null }));
              }}
              placeholder="e.g. CNT-MAIN-01"
              required
              prefixIcon={Hash}
              error={errors.code}
              style={{ marginBottom: 0 }}
            />

            <FormSelect
              label="Campus"
              name="campus"
              value={formData.campus}
              onChange={handleChange}
              options={campusSelectOptions}
              placeholder="Select Campus..."
              required
              error={errors.campus}
              style={{ marginBottom: 0 }}
            />

            <FormInput
              label="Physical Location / Building"
              name="location"
              value={formData.location}
              onChange={handleChange}
              placeholder="e.g. Student Center, Ground Floor (Block A)"
              required
              prefixIcon={MapPin}
              error={errors.location}
              style={{ marginBottom: 0 }}
            />
          </div>
        </div>

        {/* Section 2: Contact Information */}
        <div style={{ marginBottom: '14px' }}>
          <h3 style={{
            fontSize: '13.5px',
            fontWeight: 600,
            color: 'var(--text-primary)',
            paddingBottom: '6px',
            borderBottom: '1px solid var(--border-color)',
            marginBottom: '10px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <Phone size={16} style={{ color: 'var(--color-accent)' }} />
            Contact & Communications
          </h3>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '10px 14px'
          }}>
            <FormInput
              label="Contact Number"
              name="contactPhone"
              value={formData.contactPhone}
              onChange={(e) => {
                const contactNumber = e.target.value.replace(/\D/g, '').slice(0, 10);
                setFormData(prev => ({ ...prev, contactPhone: contactNumber }));
                if (errors.contactPhone) setErrors(prev => ({ ...prev, contactPhone: '' }));
              }}
              placeholder="10-digit contact number"
              type="tel"
              inputMode="numeric"
              pattern="[6-9][0-9]{9}"
              maxLength={10}
              required
              prefixIcon={Phone}
              error={errors.contactPhone}
              style={{ marginBottom: 0 }}
            />

            <FormInput
              label="Contact Email"
              name="contactEmail"
              type="email"
              value={formData.contactEmail}
              onChange={handleChange}
              placeholder="outlet.canteen@apexinstitute.edu"
              required
              prefixIcon={Mail}
              error={errors.contactEmail}
              style={{ marginBottom: 0 }}
            />
          </div>
        </div>

        {/* Section 3: FSSAI & Regulatory Standards */}
        <div style={{ marginBottom: '14px' }}>
          <h3 style={{
            fontSize: '13.5px',
            fontWeight: 600,
            color: 'var(--text-primary)',
            paddingBottom: '6px',
            borderBottom: '1px solid var(--border-color)',
            marginBottom: '10px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <ShieldCheck size={16} style={{ color: 'var(--color-accent)' }} />
            FSSAI & Regulatory Standards
          </h3>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '10px 14px'
          }}>
            <FormInput
              label="FSSAI License Number"
              name="fssaiLicenseNumber"
              value={formData.fssaiLicenseNumber}
              onChange={handleChange}
              placeholder="e.g. 10022044000123"
              inputMode="numeric"
              maxLength={14}
              prefixIcon={FileCheck}
              error={errors.fssaiLicenseNumber}
              style={{ marginBottom: 0 }}
            />

            <FormInput
              label="FSSAI License Valid Till"
              name="fssaiValidTill"
              type="date"
              value={formData.fssaiValidTill}
              onChange={handleChange}
              error={errors.fssaiValidTill}
              style={{ marginBottom: 0 }}
            />
          </div>
        </div>

        {/* Section 4: Staff & Personnel Assignment */}
        <div style={{ marginBottom: '14px' }}>
          <h3 style={{
            fontSize: '13.5px',
            fontWeight: 600,
            color: 'var(--text-primary)',
            paddingBottom: '6px',
            borderBottom: '1px solid var(--border-color)',
            marginBottom: '10px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <Users size={16} style={{ color: 'var(--color-accent)' }} />
            Staff & Personnel Assignment
          </h3>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '10px 14px'
          }}>
            <FormSelect
              label="Assign Chef"
              name="assignedChef"
              value={formData.assignedChef}
              onChange={handleChange}
              options={chefOptions}
              disabled={staffLoading}
              placeholder={staffLoading ? 'Loading canteen staff...' : 'Select or Assign Chef (Optional)...'}
              helperText={!staffLoading && chefOptions.length === 0 ? 'No unassigned active chef found for this campus.' : 'Only unassigned chefs for the selected campus are shown.'}
              error={errors.assignedChef}
              style={{ marginBottom: 0 }}
            />

            <FormSelect
              label="Assign Cashier"
              name="assignedCashier"
              value={formData.assignedCashier}
              onChange={handleChange}
              options={cashierOptions}
              disabled={staffLoading}
              placeholder={staffLoading ? 'Loading canteen staff...' : 'Select or Assign Cashier (Optional)...'}
              helperText={!staffLoading && cashierOptions.length === 0 ? 'No unassigned active cashier found for this campus.' : 'Only unassigned cashiers for the selected campus are shown.'}
              error={errors.assignedCashier}
              style={{ marginBottom: 0 }}
            />
          </div>
        </div>

        {/* Section 5: Operating Schedule & Order Settings */}
        <div style={{ marginBottom: '14px' }}>
          <h3 style={{
            fontSize: '13.5px',
            fontWeight: 600,
            color: 'var(--text-primary)',
            paddingBottom: '6px',
            borderBottom: '1px solid var(--border-color)',
            marginBottom: '10px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <Clock size={16} style={{ color: 'var(--color-accent)' }} />
            Operating Schedule & Order Settings
          </h3>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '10px 14px',
            marginBottom: '10px'
          }}>
            <TimeInput
              label="Opening Time"
              name="openingTime"
              value={formData.openingTime}
              onChange={handleChange}
              required
              error={errors.openingTime}
              style={{ marginBottom: 0 }}
            />

            <TimeInput
              label="Closing Time"
              name="closingTime"
              value={formData.closingTime}
              onChange={handleChange}
              required
              error={errors.closingTime}
              style={{ marginBottom: 0 }}
            />

            <FormSelect
              label="Operational Status"
              name="status"
              value={formData.status}
              onChange={handleChange}
              options={[
                { value: 'Active', label: 'Active' },
                { value: 'Inactive', label: 'Inactive' }
              ]}
              required
              error={errors.status}
              style={{ marginBottom: 0 }}
            />
          </div>

          <WorkingDaysSelector
            label="Working Days of Operation"
            value={formData.workingDays}
            onChange={handleWorkingDaysChange}
            required
            error={errors.workingDays}
            style={{ marginBottom: 0 }}
          />

          {/* Order Acceptance Availability Toggle */}
          <div style={{
            marginTop: '10px',
            padding: '10px 14px',
            backgroundColor: 'var(--bg-app)',
            borderRadius: 'var(--border-radius-md)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap'
          }}>
            <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Order Acceptance Availability
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                name="isOrderAcceptanceEnabled"
                checked={formData.isOrderAcceptanceEnabled}
                onChange={handleChange}
                style={{ width: '18px', height: '18px', accentColor: 'var(--color-accent)', cursor: 'pointer' }}
              />
              <span style={{ fontSize: '13px', fontWeight: 600, color: formData.isOrderAcceptanceEnabled ? 'var(--color-success-text)' : 'var(--text-muted)' }}>
                {formData.isOrderAcceptanceEnabled ? 'Accepting Orders' : 'Orders Suspended'}
              </span>
            </label>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: '12px',
          paddingTop: '12px',
          borderTop: '1px solid var(--border-color)'
        }}>
          <Button
            type="submit"
            variant="primary"
            icon={Save}
            loading={isSubmitting}
          >
            {isEdit ? 'Update Canteen Outlet' : 'Save Canteen Outlet'}
          </Button>
        </div>
      </div>
    </form>
  );
};
