import { useEffect } from "react";
import CompanyAdministration from "@/components/admin/company/CompanyAdministration";

export default function CompanyAdmin() {
  useEffect(() => {
    document.title = "Company Administration";
  }, []);

  return (
    <div className="mx-auto w-full max-w-5xl p-4 sm:p-6">
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-slate-900">Company Administration</h1>
        <p className="text-sm text-slate-600">
          Each person works for one company. Manage your company's staff and their company roles here.
        </p>
      </div>
      <CompanyAdministration />
    </div>
  );
}