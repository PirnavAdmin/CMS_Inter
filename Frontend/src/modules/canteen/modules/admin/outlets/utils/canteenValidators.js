/**
 * Canteen form validation rules
 */

export const normalizeStaffNameKey = (raw = '') =>
  String(raw || '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export const findChefConflictOutlet = (chefValue, existingCanteens = [], currentId = null) => {
  const targetKey = normalizeStaffNameKey(chefValue);
  if (!targetKey) return null;

  return (existingCanteens || []).find((c) => {
    if (!c) return false;
    const cid = String(c.id ?? c.outletId ?? '');
    if (currentId != null && cid === String(currentId)) return false;
    if (c.code === 'WH-01' || (c.name || '').toLowerCase().includes('warehouse')) return false;

    const candidates = [
      c.assignedChef,
      c.chef,
      ...(Array.isArray(c.assignedStaff)
        ? c.assignedStaff.filter((s) => /chef|cook|kitchen/i.test(s?.role || '')).map((s) => s?.name)
        : []),
    ];
    return candidates.some((cand) => normalizeStaffNameKey(cand) === targetKey);
  }) || null;
};

export const findCashierConflictOutlet = (cashierValue, existingCanteens = [], currentId = null) => {
  const targetKey = normalizeStaffNameKey(cashierValue);
  if (!targetKey) return null;

  return (existingCanteens || []).find((c) => {
    if (!c) return false;
    const cid = String(c.id ?? c.outletId ?? '');
    if (currentId != null && cid === String(currentId)) return false;
    if (c.code === 'WH-01' || (c.name || '').toLowerCase().includes('warehouse')) return false;

    const candidates = [
      c.assignedCashier,
      c.cashier,
      ...(Array.isArray(c.assignedStaff)
        ? c.assignedStaff.filter((s) => /cashier|billing/i.test(s?.role || '')).map((s) => s?.name)
        : []),
    ];
    return candidates.some((cand) => normalizeStaffNameKey(cand) === targetKey);
  }) || null;
};

export const validateCanteenForm = (formData, existingCanteens = [], currentId = null) => {
  const errors = {};

  // Name
  if (!formData.name || !formData.name.trim()) {
    errors.name = 'Canteen Name is required.';
  } else if (formData.name.trim().length < 3) {
    errors.name = 'Canteen Name must be at least 3 characters.';
  } else if (formData.name.trim().length > 100) {
    errors.name = 'Canteen Name cannot exceed 100 characters.';
  }

  // Code
  if (!formData.code || !formData.code.trim()) {
    errors.code = 'Canteen Code is required.';
  } else {
    const codePattern = /^[A-Z0-9_-]{3,20}$/;
    const upperCode = formData.code.trim().toUpperCase();
    if (!codePattern.test(upperCode)) {
      errors.code = 'Canteen Code must be 3-20 uppercase alphanumeric characters (hyphens/underscores allowed).';
    } else {
      const isDuplicate = existingCanteens.some(
        c => c.code.toUpperCase() === upperCode && c.id !== currentId
      );
      if (isDuplicate) {
        errors.code = `Canteen Code '${upperCode}' is already in use by another outlet.`;
      }
    }
  }

  // Campus
  if (!formData.campus || !formData.campus.trim()) {
    errors.campus = 'Please select a campus for this outlet.';
  }

  // Location
  if (!formData.location || !formData.location.trim()) {
    errors.location = 'Physical location / building is required.';
  } else if (formData.location.trim().length < 3) {
    errors.location = 'Location description must be at least 3 characters.';
  }

  // Contact Phone (Indian 10-digit mobile standard)
  if (!formData.contactPhone || !formData.contactPhone.trim()) {
    errors.contactPhone = 'Contact phone number is required.';
  } else {
    const phonePattern = /^[6-9]\d{9}$/;
    if (!phonePattern.test(formData.contactPhone.trim())) {
      errors.contactPhone = 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.';
    }
  }

  // Contact Email
  if (!formData.contactEmail || !formData.contactEmail.trim()) {
    errors.contactEmail = 'Contact email address is required.';
  } else {
    const emailPattern = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailPattern.test(formData.contactEmail.trim())) {
      errors.contactEmail = 'Please enter a valid outlet email address.';
    }
  }

  // FSSAI License Number (Indian 14-digit standard)
  if (formData.fssaiLicenseNumber && formData.fssaiLicenseNumber.trim()) {
    const fssaiPattern = /^[12]\d{13}$/;
    if (!fssaiPattern.test(formData.fssaiLicenseNumber.trim())) {
      errors.fssaiLicenseNumber = 'FSSAI License Number must be a valid 14-digit Indian FSSAI number starting with 1 or 2.';
    }
  }

  // Opening & Closing Time
  if (!formData.openingTime) {
    errors.openingTime = 'Opening time is required.';
  }
  if (!formData.closingTime) {
    errors.closingTime = 'Closing time is required.';
  }
  if (formData.openingTime && formData.closingTime) {
    if (formData.openingTime >= formData.closingTime) {
      errors.closingTime = 'Closing time must be later than opening time.';
    }
  }

  // Working Days
  if (!formData.workingDays || !Array.isArray(formData.workingDays) || formData.workingDays.length === 0) {
    errors.workingDays = 'Please select at least one operating day.';
  }

  // Status
  if (!formData.status) {
    errors.status = 'Status is required.';
  }

  // Chef uniqueness: One chef cannot be assigned to two outlets
  if (formData.assignedChef && formData.assignedChef.trim()) {
    const conflictOutlet = findChefConflictOutlet(formData.assignedChef, existingCanteens, currentId);
    if (conflictOutlet) {
      const displayChef = String(formData.assignedChef).replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
      errors.assignedChef = `Chef "${displayChef}" is already assigned to "${conflictOutlet.name}". One chef cannot be assigned to two outlets.`;
    }
  }

  // Cashier uniqueness: One cashier cannot be assigned to two outlets
  if (formData.assignedCashier && formData.assignedCashier.trim()) {
    const conflictOutlet = findCashierConflictOutlet(formData.assignedCashier, existingCanteens, currentId);
    if (conflictOutlet) {
      const displayCashier = String(formData.assignedCashier).replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
      errors.assignedCashier = `Cashier "${displayCashier}" is already assigned to "${conflictOutlet.name}". One cashier cannot be assigned to two outlets.`;
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors
  };
};

