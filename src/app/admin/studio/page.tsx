import { RemixStudio } from "@/components/admin/remix-studio";
import { requireAdminPage } from "@/lib/auth/guards";

export default async function AdminStudioPage() {
  await requireAdminPage();

  return <RemixStudio />;
}
