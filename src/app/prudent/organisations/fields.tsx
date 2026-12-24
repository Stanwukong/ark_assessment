import { Field } from "@/components/ui";
import type { Organisation } from "@/lib/types";

export function OrganisationFields({ value }: { value?: Organisation }) {
  return (
    <>
      <Field label="Name" name="name" required defaultValue={value?.name} />
      <Field label="Sector" name="sector" defaultValue={value?.sector ?? ""} />
      <Field label="Contact name" name="contact_name" defaultValue={value?.contact_name ?? ""} />
      <Field label="Contact email" name="contact_email" type="email" defaultValue={value?.contact_email ?? ""} />
      <Field label="Contact phone" name="contact_phone" type="tel" defaultValue={value?.contact_phone ?? ""} />
      <Field label="Address" name="address" defaultValue={value?.address ?? ""} />
    </>
  );
}
