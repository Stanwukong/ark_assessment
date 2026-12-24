import type { ReactNode } from "react";
import { Badge, linkClass, Table } from "@/components/ui";
import { day, label, moment, number } from "@/lib/format";
import type { Evidence, ReportVersion } from "@/lib/types";

export type MilestoneResult = { milestone_id: string; status: string; note: string | null };

export function Findings({ version, expected, unit, milestones, results }: {
  version: ReportVersion; expected: number; unit: string;
  milestones: { id: string; title: string }[]; results: MilestoneResult[];
}) {
  const result = new Map(results.map((row) => [row.milestone_id, row]));
  return (
    <>
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div><dt className="text-slate-600">Observed on</dt><dd>{day(version.observed_on)}</dd></div>
        <div><dt className="text-slate-600">Total verified volume to date</dt><dd>{version.actual_volume === null ? "Not measured" : `${number(version.actual_volume)} of ${number(expected)} ${unit}s`}</dd></div>
        <div className="sm:col-span-2"><dt className="text-slate-600">Observations</dt><dd className="whitespace-pre-line">{version.findings}</dd></div>
      </dl>
      <h3 className="mb-2 mt-5 text-sm font-semibold">Milestones</h3>
      <Table columns={["Milestone", "Status", "Note"]} empty="No milestones were assessed.">
        {milestones.filter((m) => result.has(m.id)).map((m) => (
          <tr key={m.id}><td>{m.title}</td><td><Badge value={result.get(m.id)!.status} /></td><td>{result.get(m.id)!.note ?? "—"}</td></tr>
        ))}
      </Table>
    </>
  );
}

export function EvidenceTable({ files, action }: { files: Evidence[]; action?: (file: Evidence) => ReactNode }) {
  return (
    <Table columns={["File", "Type", "Added", "Fingerprint", ...(action ? [""] : [])]} empty="No evidence attached.">
      {files.map((file) => (
        <tr key={file.id}>
          <td><a href={`/evidence/${file.id}`} target="_blank" rel="noreferrer" className={linkClass}>{file.file_name}</a> <span className="text-slate-600">({number(Math.ceil(file.size_bytes / 1024))} KB)</span></td>
          <td>{label(file.kind)}</td>
          <td className="whitespace-nowrap">{moment(file.uploaded_at)}</td>
          <td className="font-mono text-xs" title={file.sha256}>{file.sha256.slice(0, 12)}</td>
          {action && <td>{action(file)}</td>}
        </tr>
      ))}
    </Table>
  );
}
