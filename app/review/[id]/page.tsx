import { notFound } from "next/navigation";
import { loadReport } from "@/lib/reports";
import { ReportView } from "@/components/report-view";

export const dynamic = "force-dynamic";

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = loadReport(id);
  if (!report) notFound();
  return <ReportView report={report} />;
}
