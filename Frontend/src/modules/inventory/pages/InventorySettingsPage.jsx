import ExamCellSettingsPage from "@/modules/exam-cell/pages/ExamCellSettingsPage.jsx";

export default function InventorySettingsPage() {
  return (
    <ExamCellSettingsPage
      subtitle="Manage your inventory account, profile settings, password, and appearance preferences."
      profilePath="/inventory-dashboard/profile"
      embedded
    />
  );
}
