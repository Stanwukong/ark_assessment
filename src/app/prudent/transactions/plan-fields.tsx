import { Field, TextArea } from "@/components/ui";
import type { Transaction } from "@/lib/types";

/** The plan fields shared by the new and edit forms. */
export function PlanFields({ value, unit }: { value?: Transaction; unit?: string }) {
  return (
    <>
      <Field label="Title" name="title" required defaultValue={value?.title} wide />
      <TextArea label="Commercial activity" name="activity" required defaultValue={value?.activity} rows={2} />
      <Field label={`Expected volume${unit ? ` (${unit}s)` : ""}`} name="expected_volume" inputMode="decimal" required defaultValue={value?.expected_volume} />
      <Field label="Shortfall alert threshold (%)" name="shortfall_threshold_pct" inputMode="decimal" required defaultValue={value?.shortfall_threshold_pct ?? 10} hint="An alert is raised at or above this shortfall." />
      <Field label="Procurement price (₦ per unit)" name="procurement_price" inputMode="decimal" defaultValue={value?.procurement_price ?? ""} />
      <Field label="Projected selling price (₦ per unit)" name="projected_selling_price" inputMode="decimal" defaultValue={value?.projected_selling_price ?? ""} />
      <Field label="Start date" name="starts_on" type="date" required defaultValue={value?.starts_on} />
      <Field label="End date" name="ends_on" type="date" required defaultValue={value?.ends_on} />
      <Field label="Price fall alert threshold (%)" name="price_drop_threshold_pct" inputMode="decimal" required defaultValue={value?.price_drop_threshold_pct ?? 10} hint="An alert is raised when the market price falls this far below the projected selling price." />
    </>
  );
}
