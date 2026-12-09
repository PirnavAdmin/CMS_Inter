import React, { useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useCanteens } from '../hooks/useCanteens';
import { PageHeader } from '../../../../components/common/PageHeader';
import { CanteenForm } from '../components/CanteenForm';
import { EmptyState } from '../../../../components/common/EmptyState';
import { Button } from '../../../../components/common/Button';
import { Store, ArrowLeft } from 'lucide-react';
import { adminCanteenPath } from '../../../../utils/canteenPortalPaths';

export const EditCanteenPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getCanteen, updateCanteen, canteens, loading } = useCanteens();

  const canteen = useMemo(() => getCanteen(id), [getCanteen, id]);

  const handleUpdate = async (formData) => {
    await updateCanteen(id, {
      ...canteen,
      ...formData,
    });
    navigate(adminCanteenPath('outlets'), { replace: true });
  };

  const handleBack = () => {
    navigate(adminCanteenPath('outlets'));
  };

  if (loading) {
    return (
      <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-secondary)' }}>
        Loading canteen details...
      </div>
    );
  }

  if (!canteen) {
    return (
      <div>
        <PageHeader
          title="Edit Canteen Outlet"
          breadcrumbItems={[
            { label: 'Canteen Outlets', path: adminCanteenPath('outlets') },
            { label: 'Edit Outlet' }
          ]}
        />
        <EmptyState
          icon={Store}
          title="Outlet Not Found"
          message={`No canteen outlet found matching identifier "${id}". It may have been removed.`}
          actionLabel="Return to Canteen List"
          onAction={() => navigate(adminCanteenPath('outlets'))}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={`Edit Canteen: ${canteen.name}`}
        description={`Modify operational hours, campus assignment, contact records, or working days for ${canteen.code}.`}
        breadcrumbItems={[
          { label: 'Canteen Outlets', path: adminCanteenPath('outlets') },
          { label: canteen.name, path: adminCanteenPath(`outlets/${id}`) },
          { label: 'Edit' }
        ]}
        actions={
          <Button
            variant="secondary"
            icon={ArrowLeft}
            onClick={handleBack}
          >
            Back to Outlets
          </Button>
        }
      />

      <CanteenForm
        initialValues={canteen}
        onSubmit={handleUpdate}
        isEdit={true}
        allCanteens={canteens}
      />
    </div>
  );
};

export default EditCanteenPage;

