import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Camera, Upload, Sparkles, Loader2, CheckCircle2, Globe, AlertCircle } from 'lucide-react';
import { Button } from '../../../../components/common/Button';
import { Modal } from '../../../../components/modals/Modal';
import { ALLERGENS, FOOD_TYPES } from '../../../../constants/appConstants';
import { canteenService } from '../../outlets/services/canteenService';
import { categoryService } from '../../categories/services/categoryService';
import { mediaService } from '../../../../services/api/mediaService';
import { SafeImage } from '../../../../components/common/SafeImage';
import { useAuth } from '../../../../app/providers/AuthProvider';
import { useToast } from '../../../../app/providers/ToastProvider';
import { useCanteens } from '../../outlets/hooks/useCanteens';
import { useCategories } from '../../categories/hooks/useCategories';

export const MenuModal = ({
  isOpen,
  onClose,
  onSubmit,
  initialData = null,
  loading = false,
  title = 'Add Menu Item',
  selectedOutlet: propSelectedOutlet,
  staffMode = false,
  authorizedOutlets,
  isOutletLocked = false
}) => {
  const { selectedOutlet: globalOutlet, canteens: contextCanteens, myAssignedOutlet } = useCanteens();
  const { categories: contextCategories } = useCategories();
  const assignedOutletId = myAssignedOutlet?.outletId ?? myAssignedOutlet?.id ?? null;
  const activeSelectedOutlet = assignedOutletId ? String(assignedOutletId) : (propSelectedOutlet !== undefined ? propSelectedOutlet : globalOutlet);

  const [outlets, setOutlets] = useState([]);
  const [categories, setCategories] = useState([]);

  const campusOutlets = React.useMemo(() => {
    const list =
      staffMode && Array.isArray(authorizedOutlets)
        ? authorizedOutlets
        : (Array.isArray(outlets) && outlets.length > 0
            ? outlets
            : (Array.isArray(contextCanteens) ? contextCanteens : []));

    return list.filter(out => {
      const id = Number(out.outletId || out.id);
      const code = String(out.code || '').toUpperCase();
      const name = String(out.name || out.outletName || '').toLowerCase();
      if (id === 4 || code === 'WH-01' || name.includes('warehouse')) return false;
      if (String(out.outletId || out.id).toUpperCase() === 'ALL' || name.includes('all campus') || name.includes('all outlets')) return false;
      return true;
    });
  }, [staffMode, authorizedOutlets, outlets, contextCanteens]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imagePreview, setImagePreview] = useState('');
  const [photoSourceMode, setPhotoSourceMode] = useState('upload'); // 'upload' | 'url'
  const [imageLoadError, setImageLoadError] = useState(false);
  const [isCustomFoodType, setIsCustomFoodType] = useState(false);
  const [customFoodTypeValue, setCustomFoodTypeValue] = useState('');
  const [uploadSuccessMessage, setUploadSuccessMessage] = useState('');
  const toast = useToast();

  const [formData, setFormData] = useState({
    name: '',
    code: '',
    description: '',
    category: '',
    categoryId: 1,
    outletId: 1,
    foodType: FOOD_TYPES.VEG,
    price: '',
    discountPercent: 0,
    dailyCapacity: '',
    servingSize: '',
    calories: '',
    imageUrl: '',
    allergens: [],
    publicationStatus: 'Published',
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    startTime: '11:00',
    endTime: '16:00',
    variants: [],
    addOns: []
  });

  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!isOpen) return undefined;
    let isMounted = true;
    Promise.all([
      staffMode && Array.isArray(authorizedOutlets)
        ? Promise.resolve(authorizedOutlets)
        : canteenService.getAll().catch(() => []),
      categoryService.getAll().catch(() => [])
    ]).then(([outletsData, categoriesData]) => {
      if (isMounted) {
        const parsedOutlets = Array.isArray(outletsData)
          ? outletsData
          : (Array.isArray(outletsData?.data) ? outletsData.data : []);
        if (parsedOutlets.length > 0 || staffMode) {
          const filteredOutlets = parsedOutlets.filter(o => {
            const oid = Number(o.outletId || o.id);
            const code = String(o.code || '').toUpperCase();
            const name = String(o.name || o.outletName || '').toLowerCase();
            return oid !== 4 && code !== 'WH-01' && !name.includes('warehouse');
          });
          setOutlets(filteredOutlets);
        }

        const parsedCategories = Array.isArray(categoriesData)
          ? categoriesData
          : (Array.isArray(categoriesData?.data)
              ? categoriesData.data
              : (Array.isArray(categoriesData?.categories) ? categoriesData.categories : []));
        if (Array.isArray(parsedCategories) && parsedCategories.length > 0) {
          setCategories(parsedCategories);
        }
      }
    });
    return () => { isMounted = false; };
  }, [isOpen, initialData, staffMode, authorizedOutlets]);

  const availableCategories = React.useMemo(() => {
    const source = categories.length > 0
      ? categories
      : (Array.isArray(contextCategories) ? contextCategories : []);
    const selectedOutletIdStr = String(assignedOutletId || formData.outletId || '');

    const hasOutletMetadata = source.some(
      (c) =>
        c.outletId != null ||
        c.canteenId != null ||
        (Array.isArray(c.outletIds) && c.outletIds.length > 0) ||
        (Array.isArray(c.outlets) && c.outlets.length > 0)
    );

    return source.filter((c) => {
      const isActive = String(c.status || '').toLowerCase() === 'active' || c.isActive === true;
      const isInitialMatch = initialData && (
        c.name === initialData.category ||
        Number(c.id || c.categoryId) === Number(initialData.categoryId)
      );
      if (!isActive && !isInitialMatch) return false;

      if (!hasOutletMetadata || !selectedOutletIdStr) return true;

      if (c.outletId != null && String(c.outletId) === selectedOutletIdStr) return true;
      if (c.canteenId != null && String(c.canteenId) === selectedOutletIdStr) return true;
      if (Array.isArray(c.outletIds) && c.outletIds.map(String).includes(selectedOutletIdStr)) return true;
      if (Array.isArray(c.outlets) && c.outlets.some((o) => String(o?.outletId ?? o?.id ?? o) === selectedOutletIdStr)) return true;

      const catHasAnyOutlet =
        c.outletId != null ||
        c.canteenId != null ||
        (Array.isArray(c.outletIds) && c.outletIds.length > 0) ||
        (Array.isArray(c.outlets) && c.outlets.length > 0);
      return !catHasAnyOutlet;
    });
  }, [categories, contextCategories, assignedOutletId, formData.outletId, initialData]);

  useEffect(() => {
    if (!isOpen) return;
    if (availableCategories.length === 0) {
      if (formData.category !== '') {
        setFormData((prev) => ({ ...prev, category: '', categoryId: '' }));
      }
      return;
    }
    const stillValid = availableCategories.some(
      (c) => c.name === formData.category || Number(c.id || c.categoryId) === Number(formData.categoryId)
    );
    if (!stillValid) {
      const firstCat = availableCategories[0];
      setFormData((prev) => ({
        ...prev,
        category: firstCat.name,
        categoryId: firstCat.id || firstCat.categoryId || 1
      }));
    }
  }, [isOpen, availableCategories, formData.category, formData.categoryId]);

  useEffect(() => {
    if (initialData) {
      const currentImg = initialData.imageUrl || '';
      const initType = initialData.foodType || FOOD_TYPES.VEG;
      const isStd = [FOOD_TYPES.VEG, FOOD_TYPES.NON_VEG, FOOD_TYPES.EGG].includes(initType);
      setIsCustomFoodType(!isStd && Boolean(initType));
      setCustomFoodTypeValue(!isStd && Boolean(initType) ? initType : '');

      setFormData({
        name: initialData.name || '',
        code: initialData.code || '',
        description: initialData.description || '',
        category: initialData.category || '',
        categoryId: Number(initialData.categoryId) || '',
        outletId: Number(initialData.outletId) || '',
        foodType: initType,
        price: initialData.price || '',
        discountPercent: initialData.discountPercent !== undefined ? initialData.discountPercent : 0,
        dailyCapacity: initialData.dailyCapacity || '',
        servingSize: initialData.servingSize || '',
        calories: initialData.calories || '',
        imageUrl: currentImg,
        allergens: initialData.allergens || [],
        publicationStatus: initialData.publicationStatus || 'Published',
        workingDays: initialData.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        startTime: initialData.startTime || '11:00',
        endTime: initialData.endTime || '16:00',
        variants: initialData.variants || [],
        addOns: initialData.addOns || []
      });
      setImagePreview(currentImg);
      setImageLoadError(false);
      setUploadSuccessMessage('');
      if (currentImg.startsWith('http://') || currentImg.startsWith('https://')) {
        setPhotoSourceMode('url');
      } else {
        setPhotoSourceMode('upload');
      }
    } else {
      setIsCustomFoodType(false);
      setCustomFoodTypeValue('');
      const firstActiveCat = categories.find(c => String(c.status || '').toLowerCase() === 'active' || c.isActive === true) || categories[0];

      let defaultOutletId = staffMode ? '' : 1;
      const currentSelected = activeSelectedOutlet;
      if (currentSelected && String(currentSelected).toUpperCase() !== 'ALL') {
        const matched = campusOutlets.find(o => String(o.outletId || o.id) === String(currentSelected));
        if (matched) {
          defaultOutletId = Number(matched.outletId || matched.id);
        } else if (!staffMode) {
          defaultOutletId = Number(currentSelected) || 1;
        } else if (campusOutlets.length > 0) {
          defaultOutletId = Number(campusOutlets[0].outletId || campusOutlets[0].id);
        }
      } else if (staffMode) {
        if (campusOutlets.length > 0) {
          defaultOutletId = Number(campusOutlets[0].outletId || campusOutlets[0].id);
        }
      } else {
        const mainCanteen = campusOutlets.find(o => Number(o.outletId || o.id) === 1 || String(o.name).toLowerCase().includes('main canteen'));
        if (mainCanteen) {
          defaultOutletId = Number(mainCanteen.outletId || mainCanteen.id);
        } else if (campusOutlets.length > 0) {
          defaultOutletId = Number(campusOutlets[0].outletId || campusOutlets[0].id);
        }
      }

      setFormData({
        name: '',
        code: '',
        description: '',
        category: firstActiveCat?.name || '',
        categoryId: firstActiveCat?.id || firstActiveCat?.categoryId || '',
        outletId: defaultOutletId,
        foodType: FOOD_TYPES.VEG,
        price: '',
        discountPercent: 0,
        dailyCapacity: '',
        servingSize: '',
        calories: '',
        imageUrl: '',
        allergens: [],
        publicationStatus: 'Published',
        workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        startTime: '11:00',
        endTime: '16:00',
        variants: [],
        addOns: []
      });
      setImagePreview('');
      setImageLoadError(false);
      setUploadSuccessMessage('');
      setPhotoSourceMode('upload');
    }
    setErrors({});
  }, [initialData, isOpen, categories, campusOutlets, activeSelectedOutlet, staffMode]);

  if (!isOpen) return null;

  const handleImageUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    // Check size limit: 5MB
    if (file.size > 5 * 1024 * 1024) {
      setErrors(prev => ({ ...prev, imageUrl: 'Image size exceeds 5MB limit. Please upload a smaller photo.' }));
      return;
    }

    // Instant local preview
    const localBlobUrl = URL.createObjectURL(file);
    setImagePreview(localBlobUrl);
    setImageLoadError(false);
    setUploadingImage(true);
    setPhotoSourceMode('upload');
    setErrors(prev => {
      const { imageUrl, ...rest } = prev;
      return rest;
    });

    try {
      const result = await mediaService.uploadImage(file, 'menu');
      const savedPath = result?.fileUrl || result?.data?.fileUrl || '';
      if (savedPath) {
        setFormData(prev => ({ ...prev, imageUrl: savedPath }));
        // Retain the instant localBlobUrl so user immediately sees their photo without interruption
        setImagePreview(localBlobUrl);
        setImageLoadError(false);
        setUploadSuccessMessage('Photo uploaded successfully');
        if (toast?.success) {
          toast.success('Upload Successful', 'Photo uploaded successfully.');
        }
      }
    } catch (err) {
      console.error('Image upload failed:', err);
      setErrors(prev => ({
        ...prev,
        imageUrl: err?.message || 'Failed to upload image. Please try again.'
      }));
      setImagePreview(formData.imageUrl || '');
      setUploadSuccessMessage('');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleRemovePhoto = () => {
    setFormData(prev => ({ ...prev, imageUrl: '' }));
    setImagePreview('');
    setImageLoadError(false);
    setUploadSuccessMessage('');
    setErrors(prev => {
      const { imageUrl, ...rest } = prev;
      return rest;
    });
  };

  const validate = () => {
    const errs = {};
    if (!formData.name.trim()) errs.name = 'Item name is required.';
    if (!formData.category && !formData.categoryId) errs.category = 'Please select an active category.';
    if (staffMode) {
      const selectedOid = Number(formData.outletId);
      if (!selectedOid || selectedOid <= 0) {
        errs.outletId = 'An authorized campus outlet is required.';
      } else if (
        campusOutlets.length === 0 ||
        !campusOutlets.some(o => Number(o.outletId || o.id) === selectedOid)
      ) {
        errs.outletId = 'You are not authorized to manage menu items for the selected outlet.';
      }
    }
    if (!formData.price || Number(formData.price) <= 0) errs.price = 'Price must be a positive amount.';
    if (!formData.dailyCapacity || Number(formData.dailyCapacity) <= 0) errs.dailyCapacity = 'Daily capacity must be greater than zero.';
    if (!formData.description.trim()) errs.description = 'Description is required before publishing.';
    if (isCustomFoodType && !customFoodTypeValue.trim()) {
      errs.foodType = 'Please specify custom food type.';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    const numericOutletId = Number(formData.outletId) || (staffMode ? 0 : (campusOutlets[0]?.outletId ?? campusOutlets[0]?.id ?? 1));
    const matchedOutlet = campusOutlets.find(o => Number(o.outletId ?? o.id) === numericOutletId);
    const resolvedCampusId = Number(matchedOutlet?.campusId ?? matchedOutlet?.CampusId ?? user?.campusId ?? user?.CampusId ?? 0) || undefined;
    const matchedCategory = categories.find(c => c.name === formData.category || c.id === formData.categoryId);
    const numericCategoryId = Number(formData.categoryId) || (matchedCategory?.id || matchedCategory?.categoryId || 1);

    let cleanedImageUrl = formData.imageUrl ? formData.imageUrl.trim() : '';
    const uploadsMatch = cleanedImageUrl.match(/\/uploads\/.*$/i);
    if (uploadsMatch) {
      cleanedImageUrl = uploadsMatch[0];
    } else if (cleanedImageUrl && !cleanedImageUrl.startsWith('http') && !cleanedImageUrl.startsWith('data:') && !cleanedImageUrl.startsWith('blob:')) {
      if (!cleanedImageUrl.includes('/')) {
        cleanedImageUrl = `/uploads/canteen/menu/${cleanedImageUrl}`;
      } else if (!cleanedImageUrl.startsWith('/uploads/')) {
        cleanedImageUrl = `/uploads/canteen/${cleanedImageUrl.replace(/^\/+/, '')}`;
      }
    }

    const finalFoodType = isCustomFoodType
      ? (customFoodTypeValue.trim() || 'Others')
      : formData.foodType;

    onSubmit({
      ...formData,
      foodType: finalFoodType,
      imageUrl: cleanedImageUrl,
      outletId: numericOutletId,
      ...(resolvedCampusId ? { campusId: resolvedCampusId } : {}),
      categoryId: numericCategoryId,
      price: Number(formData.price),
      discountPercent: Number(formData.discountPercent) || 0,
      dailyCapacity: Number(formData.dailyCapacity) || 100,
      code: formData.code?.trim() || `MI-${Date.now().toString().slice(-4)}`
    });
  };

  const handleAllergenToggle = (allergen) => {
    setFormData(prev => ({
      ...prev,
      allergens: prev.allergens.includes(allergen)
        ? prev.allergens.filter(a => a !== allergen)
        : [...prev.allergens, allergen]
    }));
  };

  const handleAddVariant = () => {
    setFormData(prev => ({
      ...prev,
      variants: [...prev.variants, { id: `v-${Date.now()}`, name: '', price: '' }]
    }));
  };

  const handleRemoveVariant = (idx) => {
    setFormData(prev => ({
      ...prev,
      variants: prev.variants.filter((_, i) => i !== idx)
    }));
  };

  const handleVariantChange = (idx, field, val) => {
    setFormData(prev => {
      const updated = [...prev.variants];
      updated[idx] = { ...updated[idx], [field]: val };
      return { ...prev, variants: updated };
    });
  };

  const handleAddAddOn = () => {
    setFormData(prev => ({
      ...prev,
      addOns: [...prev.addOns, { id: `a-${Date.now()}`, name: '', price: '' }]
    }));
  };

  const handleRemoveAddOn = (idx) => {
    setFormData(prev => ({
      ...prev,
      addOns: prev.addOns.filter((_, i) => i !== idx)
    }));
  };

  const handleAddOnChange = (idx, field, val) => {
    setFormData(prev => {
      const updated = [...prev.addOns];
      updated[idx] = { ...updated[idx], [field]: val };
      return { ...prev, addOns: updated };
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={loading ? () => {} : onClose}
      title={title}
      subtitle="Configure dish specification, dietary allergens, dish photo, pricing and daily kitchen quotas."
      respectNavbar={true}
      maxWidth="720px"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button" disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="menu-item-form" loading={loading}>
            {initialData ? 'Save Changes' : 'Create Menu Item'}
          </Button>
        </>
      }
    >
      <form id="menu-item-form" onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Row 1: Item Name, Code & Food Type */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Item Name *
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Paneer Butter Masala Combo"
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: `1px solid ${errors.name ? 'var(--color-danger)' : 'var(--border-color)'}`,
                  borderRadius: 'var(--border-radius-md)'
                }}
              />
              {errors.name && <span style={{ fontSize: '11px', color: 'var(--color-danger)' }}>{errors.name}</span>}
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Item Code (SKU)
              </label>
              <input
                type="text"
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                placeholder="e.g. PBM-01"
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-md)'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Food Type *
              </label>
              <select
                value={isCustomFoodType ? 'Others' : formData.foodType}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'Others') {
                    setIsCustomFoodType(true);
                    setFormData(prev => ({ ...prev, foodType: customFoodTypeValue || 'Others' }));
                  } else {
                    setIsCustomFoodType(false);
                    setFormData(prev => ({ ...prev, foodType: val }));
                  }
                  if (errors.foodType) {
                    setErrors(prev => ({ ...prev, foodType: null }));
                  }
                }}
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: `1px solid ${errors.foodType ? 'var(--color-danger)' : 'var(--border-color)'}`,
                  borderRadius: 'var(--border-radius-md)'
                }}
              >
                <option value={FOOD_TYPES.VEG}>Pure Veg (Green)</option>
                <option value={FOOD_TYPES.NON_VEG}>Non-veg (Red)</option>
                <option value={FOOD_TYPES.EGG}>Egg (Amber)</option>
                <option value="Others">Others</option>
              </select>

              {isCustomFoodType && (
                <input
                  type="text"
                  value={customFoodTypeValue}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomFoodTypeValue(val);
                    setFormData(prev => ({ ...prev, foodType: val }));
                    if (errors.foodType) {
                      setErrors(prev => ({ ...prev, foodType: null }));
                    }
                  }}
                  placeholder="Enter custom food type..."
                  style={{
                    width: '100%',
                    height: '36px',
                    marginTop: '6px',
                    padding: '0 10px',
                    fontSize: '13px',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    border: `1px solid ${errors.foodType ? 'var(--color-danger)' : 'var(--border-color)'}`,
                    borderRadius: 'var(--border-radius-md)'
                  }}
                />
              )}
              {errors.foodType && (
                <span style={{ fontSize: '11px', color: 'var(--color-danger)', marginTop: '2px', display: 'block' }}>
                  {errors.foodType}
                </span>
              )}
            </div>
          </div>

          {/* Row 2: Outlet, Category, Base Price & Discount */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Campus Outlet *
              </label>
              <select
                value={assignedOutletId || formData.outletId}
                disabled={Boolean(assignedOutletId || isOutletLocked)}
                onChange={(e) => {
                  const nextOutletId = Number(e.target.value) || 1;
                  setFormData((prev) => ({ ...prev, outletId: nextOutletId }));
                }}
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-md)',
                  opacity: (assignedOutletId || isOutletLocked) ? 0.8 : 1
                }}
              >
                {(assignedOutletId
                  ? campusOutlets.filter(out => String(out.outletId || out.id) === String(assignedOutletId))
                  : campusOutlets
                ).length > 0 ? (
                  (assignedOutletId
                    ? campusOutlets.filter(out => String(out.outletId || out.id) === String(assignedOutletId))
                    : campusOutlets
                  ).map(out => (
                    <option key={out.outletId || out.id} value={out.outletId || out.id}>
                      {out.name} ({out.code || 'MC'})
                    </option>
                  ))
                ) : assignedOutletId ? (
                  <option value={assignedOutletId}>
                    {myAssignedOutlet?.name || 'Assigned Canteen'} ({myAssignedOutlet?.code || 'OUT'})
                  </option>
                ) : (
                  <option value={1}>Main Canteen (MC-01)</option>
                )}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Category *
              </label>
              <select
                value={formData.category}
                onChange={(e) => {
                  const selectedName = e.target.value;
                  const foundCat = availableCategories.find(c => c.name === selectedName);
                  setFormData({
                    ...formData,
                    category: selectedName,
                    categoryId: foundCat?.id || foundCat?.categoryId || 1
                  });
                  if (errors.category) setErrors(prev => ({ ...prev, category: null }));
                }}
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: `1px solid ${errors.category ? 'var(--color-danger)' : 'var(--border-color)'}`,
                  borderRadius: 'var(--border-radius-md)'
                }}
              >
                {availableCategories.length > 0 ? (
                  availableCategories.map(c => (
                    <option key={c.id || c.categoryId} value={c.name}>
                      {c.name} {String(c.status || '').toLowerCase() === 'inactive' ? '(Inactive)' : ''}
                    </option>
                  ))
                ) : (
                  <option value="" disabled>No active categories available</option>
                )}
              </select>
              {errors.category && <span style={{ fontSize: '11px', color: 'var(--color-danger)' }}>{errors.category}</span>}
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Base Price (₹) *
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                value={formData.price}
                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                placeholder="120.00"
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: `1px solid ${errors.price ? 'var(--color-danger)' : 'var(--border-color)'}`,
                  borderRadius: 'var(--border-radius-md)'
                }}
              />
              {errors.price && <span style={{ fontSize: '11px', color: 'var(--color-danger)' }}>{errors.price}</span>}
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Discount (%)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                max="100"
                value={formData.discountPercent ?? 0}
                onChange={(e) => setFormData({ ...formData, discountPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                placeholder="0"
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-md)'
                }}
              />
              {formData.discountPercent > 0 && formData.price > 0 && (
                <span style={{ fontSize: '11px', color: '#16a34a', display: 'block', marginTop: '2px', fontWeight: 600 }}>
                  Effective: ₹{(formData.price * (1 - formData.discountPercent / 100)).toFixed(2)}
                </span>
              )}
            </div>
          </div>

          {/* Dish Photo Capture & Upload Field (Dual-Mode: Device Upload / Web Link) */}
          <div style={{
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius-lg)',
            padding: '14px 16px',
            backgroundColor: 'var(--bg-app)',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}>
            {/* Header: Title + Mode Toggle + Remove */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                  Dish Photo
                </label>
                <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                  Upload from camera/file (saved to server) or paste a web image link from the internet
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {/* Segmented Source Mode Selector */}
                <div style={{
                  display: 'flex',
                  backgroundColor: 'var(--bg-muted)',
                  padding: '2px',
                  borderRadius: 'var(--border-radius-full)',
                  border: '1px solid var(--border-color)'
                }}>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoSourceMode('upload');
                      setImageLoadError(false);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '4px 10px',
                      fontSize: '11px',
                      fontWeight: 600,
                      borderRadius: 'var(--border-radius-full)',
                      border: 'none',
                      backgroundColor: photoSourceMode === 'upload' ? 'var(--color-primary)' : 'transparent',
                      color: photoSourceMode === 'upload' ? '#ffffff' : 'var(--text-secondary)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <Camera size={12} />
                    <span>Device Upload</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPhotoSourceMode('url');
                      setImageLoadError(false);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '4px 10px',
                      fontSize: '11px',
                      fontWeight: 600,
                      borderRadius: 'var(--border-radius-full)',
                      border: 'none',
                      backgroundColor: photoSourceMode === 'url' ? 'var(--color-primary)' : 'transparent',
                      color: photoSourceMode === 'url' ? '#ffffff' : 'var(--text-secondary)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <Globe size={12} />
                    <span>Web Link</span>
                  </button>
                </div>

                {(formData.imageUrl || imagePreview) && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '11.5px',
                      color: 'var(--color-danger)',
                      fontWeight: 600,
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <Trash2 size={13} />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
              {/* Photo Preview Thumbnail */}
              <div style={{
                width: '140px',
                height: '110px',
                borderRadius: 'var(--border-radius-md)',
                border: '2px dashed var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                overflow: 'hidden',
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                {(imagePreview || formData.imageUrl) && !imageLoadError ? (
                  <SafeImage
                    src={imagePreview || formData.imageUrl}
                    alt="Dish Preview"
                    style={{ width: '100%', height: '100%', objectFit: 'contain', backgroundColor: 'var(--bg-muted)' }}
                    onError={() => setImageLoadError(true)}
                  />
                ) : imageLoadError ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', color: 'var(--color-danger)', textAlign: 'center', padding: '6px' }}>
                    <AlertCircle size={22} />
                    <span style={{ fontSize: '10.5px', fontWeight: 500 }}>Invalid image URL</span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', color: 'var(--text-muted)', textAlign: 'center', padding: '6px' }}>
                    <Camera size={26} style={{ opacity: 0.6 }} />
                    <span style={{ fontSize: '11px', fontWeight: 500 }}>No photo selected</span>
                  </div>
                )}

                {uploadingImage && (
                  <div style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundColor: 'rgba(0, 0, 0, 0.65)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff',
                    fontSize: '11px',
                    fontWeight: 600,
                    gap: '6px'
                  }}>
                    <Loader2 size={18} className="animate-spin" style={{ animation: 'spin 1s linear infinite' }} />
                    <span>Uploading...</span>
                  </div>
                )}
              </div>

              {/* Photo Controls: Dynamically swapped by Mode */}
              <div style={{ flex: 1, minWidth: '240px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {photoSourceMode === 'upload' ? (
                  <>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <label
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '7px 14px',
                          borderRadius: 'var(--border-radius-md)',
                          backgroundColor: 'var(--color-accent)',
                          color: '#ffffff',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: uploadingImage ? 'not-allowed' : 'pointer',
                          opacity: uploadingImage ? 0.7 : 1,
                          boxShadow: 'var(--shadow-xs)'
                        }}
                      >
                        <Camera size={14} />
                        <span>Take / Choose Photo</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          disabled={uploadingImage}
                          onChange={handleImageUpload}
                          style={{ display: 'none' }}
                        />
                      </label>

                      <label
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '7px 14px',
                          borderRadius: 'var(--border-radius-md)',
                          border: '1px solid var(--border-color)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: uploadingImage ? 'not-allowed' : 'pointer',
                          opacity: uploadingImage ? 0.7 : 1
                        }}
                      >
                        <Upload size={14} />
                        <span>Upload File</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingImage}
                          onChange={handleImageUpload}
                          style={{ display: 'none' }}
                        />
                      </label>
                    </div>

                    {formData.imageUrl && !formData.imageUrl.startsWith('http') && !formData.imageUrl.startsWith('data:') ? (
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 10px',
                        borderRadius: 'var(--border-radius-sm)',
                        backgroundColor: 'rgba(5, 150, 105, 0.1)',
                        border: '1px solid rgba(5, 150, 105, 0.25)',
                        color: '#059669',
                        fontSize: '11.5px',
                        fontWeight: 500
                      }}>
                        <CheckCircle2 size={14} />
                        <span>
                          {uploadSuccessMessage ? `${uploadSuccessMessage}: ` : 'Photo uploaded successfully: '}
                          {formData.imageUrl.split('/').pop()}
                        </span>
                      </div>
                    ) : (
                      <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        Upload photo from phone camera or local gallery. Max 5MB (.jpg, .png, .webp).
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <input
                      type="text"
                      placeholder="Paste dish image web URL (e.g. https://images.unsplash.com/...)"
                      value={formData.imageUrl?.startsWith('http') ? formData.imageUrl : ''}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        setFormData(prev => ({ ...prev, imageUrl: val }));
                        setImagePreview(val);
                        setImageLoadError(false);
                      }}
                      style={{
                        width: '100%',
                        height: '34px',
                        padding: '0 10px',
                        fontSize: '12px',
                        border: '1px solid var(--border-color)',
                        borderRadius: 'var(--border-radius-sm)',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)'
                      }}
                    />

                    {/* Quick preset dish photo chips */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '2px' }}>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <Sparkles size={11} /> Presets:
                      </span>
                      {[
                        { label: '☕ Coffee/Tea', url: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=600&q=80' },
                        { label: '🍛 Thali', url: 'https://images.unsplash.com/photo-1610192244261-3f33de3f55e4?auto=format&fit=crop&w=600&q=80' },
                        { label: '🍲 Dosa/Idli', url: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=600&q=80' },
                        { label: '🥪 Sandwich', url: 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=600&q=80' },
                        { label: '🧀 Paneer', url: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=600&q=80' },
                        { label: '🍗 Snacks/Fry', url: 'https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?auto=format&fit=crop&w=600&q=80' },
                        { label: '🥤 Drink', url: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=600&q=80' }
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setFormData(prev => ({ ...prev, imageUrl: preset.url }));
                            setImagePreview(preset.url);
                            setImageLoadError(false);
                          }}
                          style={{
                            padding: '2px 8px',
                            fontSize: '11px',
                            borderRadius: 'var(--border-radius-full)',
                            border: '1px solid var(--border-color)',
                            backgroundColor: formData.imageUrl === preset.url ? 'var(--color-primary-light)' : 'var(--bg-surface)',
                            color: formData.imageUrl === preset.url ? 'var(--color-primary)' : 'var(--text-secondary)',
                            cursor: 'pointer'
                          }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {errors.imageUrl && (
                  <span style={{ color: 'var(--color-danger)', fontSize: '11.5px', fontWeight: 500 }}>
                    {errors.imageUrl}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
              Food Description & Recipe Details *
            </label>
            <textarea
              rows={2}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Provide a clear culinary description for students and faculty..."
              style={{
                width: '100%',
                padding: '8px 10px',
                fontSize: '13px',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                border: `1px solid ${errors.description ? 'var(--color-danger)' : 'var(--border-color)'}`,
                borderRadius: 'var(--border-radius-md)'
              }}
            />
            {errors.description && <span style={{ fontSize: '11px', color: 'var(--color-danger)' }}>{errors.description}</span>}
          </div>

          {/* Row 3: Daily Capacity, Serving Size, Calories */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Daily Kitchen Capacity (Portions) *
              </label>
              <input
                type="number"
                min="1"
                value={formData.dailyCapacity}
                onChange={(e) => setFormData({ ...formData, dailyCapacity: e.target.value })}
                placeholder="100"
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: `1px solid ${errors.dailyCapacity ? 'var(--color-danger)' : 'var(--border-color)'}`,
                  borderRadius: 'var(--border-radius-md)'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Portion / Serving Size
              </label>
              <input
                type="text"
                value={formData.servingSize}
                onChange={(e) => setFormData({ ...formData, servingSize: e.target.value })}
                placeholder="e.g. 1 Plate (350g)"
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-md)'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Caloric Value
              </label>
              <input
                type="text"
                value={formData.calories}
                onChange={(e) => setFormData({ ...formData, calories: e.target.value })}
                placeholder="e.g. 480 kcal"
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-md)'
                }}
              />
            </div>
          </div>

          {/* Allergens Multiselect */}
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-primary)' }}>
              Allergen Disclaimers
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {ALLERGENS.map((alg) => {
                const checked = formData.allergens.includes(alg);
                return (
                  <button
                    key={alg}
                    type="button"
                    onClick={() => handleAllergenToggle(alg)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 'var(--border-radius-full)',
                      fontSize: '11.5px',
                      border: checked ? '1px solid var(--color-primary)' : '1px solid var(--border-color)',
                      backgroundColor: checked ? 'var(--color-primary-light)' : 'var(--bg-surface)',
                      color: checked ? 'var(--color-primary)' : 'var(--text-secondary)',
                      cursor: 'pointer'
                    }}
                  >
                    {alg}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Variants section */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <label style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                Serving Variants (e.g. Regular, Large, Thali Combo)
              </label>
              <button
                type="button"
                onClick={handleAddVariant}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--color-accent)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <Plus size={13} />
                <span>Add Variant</span>
              </button>
            </div>

            {formData.variants.map((v, idx) => (
              <div key={v.id || idx} style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                <input
                  type="text"
                  placeholder="Variant name (e.g. Regular / Large)"
                  value={v.name}
                  onChange={(e) => handleVariantChange(idx, 'name', e.target.value)}
                  style={{
                    flex: 2,
                    height: '32px',
                    padding: '0 8px',
                    fontSize: '12px',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '4px'
                  }}
                />
                <input
                  type="number"
                  placeholder="Price (₹)"
                  value={v.price}
                  onChange={(e) => handleVariantChange(idx, 'price', Number(e.target.value))}
                  style={{
                    flex: 1,
                    height: '32px',
                    padding: '0 8px',
                    fontSize: '12px',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '4px'
                  }}
                />
                <button
                  type="button"
                  onClick={() => handleRemoveVariant(idx)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--color-danger)',
                    cursor: 'pointer',
                    padding: '4px'
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>

          {/* Add-ons section */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <label style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                Add-ons & Extras (e.g. Extra Cheese, Butter Naan, Dip)
              </label>
              <button
                type="button"
                onClick={handleAddAddOn}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--color-accent)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <Plus size={13} />
                <span>Add Extra</span>
              </button>
            </div>

            {formData.addOns.map((a, idx) => (
              <div key={a.id || idx} style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                <input
                  type="text"
                  placeholder="Add-on item name"
                  value={a.name}
                  onChange={(e) => handleAddOnChange(idx, 'name', e.target.value)}
                  style={{
                    flex: 2,
                    height: '32px',
                    padding: '0 8px',
                    fontSize: '12px',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '4px'
                  }}
                />
                <input
                  type="number"
                  placeholder="Price (₹)"
                  value={a.price}
                  onChange={(e) => handleAddOnChange(idx, 'price', Number(e.target.value))}
                  style={{
                    flex: 1,
                    height: '32px',
                    padding: '0 8px',
                    fontSize: '12px',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '4px'
                  }}
                />
                <button
                  type="button"
                  onClick={() => handleRemoveAddOn(idx)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--color-danger)',
                    cursor: 'pointer',
                    padding: '4px'
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>

          {/* Schedule & Publication */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Serving Window Start
              </label>
              <input
                type="time"
                value={formData.startTime}
                onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 8px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-md)'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Serving Window End
              </label>
              <input
                type="time"
                value={formData.endTime}
                onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 8px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-md)'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-primary)' }}>
                Publication Status
              </label>
              <select
                value={formData.publicationStatus}
                onChange={(e) => setFormData({ ...formData, publicationStatus: e.target.value })}
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px',
                  fontSize: '13px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-md)'
                }}
              >
                <option value="Published">Published (Live for Orders)</option>
                <option value="Draft">Draft (Hidden from Students)</option>
              </select>
            </div>
          </div>

        </form>
    </Modal>
  );
};

export default MenuModal;
