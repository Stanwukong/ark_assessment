"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { Card, Field, FormGrid, linkClass, secondaryButton, Select } from "@/components/ui";
import { createTransaction } from "../../actions";
import { PlanFields } from "../plan-fields";

type Choice = { value: string; label: string };
type Funding = { agreement_id: string; principal: string; agreed_return: string; deployed_on: string; due_on: string };
type Milestone = { title: string; due_on: string; target_volume: string };

const noFunding: Funding = { agreement_id: "", principal: "", agreed_return: "", deployed_on: "", due_on: "" };
const noMilestone: Milestone = { title: "", due_on: "", target_volume: "" };

function useRows<T>(empty: T) {
  const [rows, setRows] = useState([{ key: 0, value: empty }]);
  return {
    rows,
    values: rows.map((row) => row.value),
    set: (key: number, change: Partial<T>) =>
      setRows((all) => all.map((row) => (row.key === key ? { ...row, value: { ...row.value, ...change } } : row))),
    add: () => setRows((all) => [...all, { key: Math.max(...all.map((row) => row.key)) + 1, value: empty }]),
    remove: (key: number) => setRows((all) => all.filter((row) => row.key !== key)),
    clear: () => setRows([{ key: 0, value: empty }]),
  };
}

export function NewTransactionForm({ investees, commodities, agreements }: {
  investees: Choice[];
  commodities: Choice[];
  agreements: (Choice & { investee_id: string })[];
}) {
  const [investee, setInvestee] = useState("");
  const funding = useRows(noFunding);
  const milestones = useRows(noMilestone);
  const available = agreements.filter((agreement) => agreement.investee_id === investee);

  return (
    <ActionForm action={createTransaction} submit="Create transaction" keepValues>
      <Card title="Transaction">
        <FormGrid>
          <Field label="Reference" name="reference" required placeholder="TXN-004" />
          <Select label="Commodity" name="commodity_id" required choices={commodities} placeholder="Choose a commodity" />
          <Select
            label="Investee" name="investee_id" required wide choices={investees} placeholder="Choose the business that owns this record"
            value={investee}
            onChange={(event) => { setInvestee(event.target.value); funding.clear(); }}
          />
          <PlanFields />
        </FormGrid>
      </Card>

      <Card title="Investors and obligations">
        <input type="hidden" name="funding" value={JSON.stringify(funding.values)} />
        {!investee && <p className="text-sm text-slate-600">Choose an investee first.</p>}
        {investee && available.length === 0 && (
          <p className="text-sm">
            This investee has no active agreement. <Link href="/prudent/agreements" className={linkClass}>Add or activate one</Link> first.
          </p>
        )}
        {available.length > 0 && (
          <div className="space-y-5">
            {funding.rows.map(({ key, value }) => (
              <FormGrid key={key}>
                <Select label="Investor and agreement" required wide choices={available} placeholder="Choose an agreement" value={value.agreement_id} onChange={(e) => funding.set(key, { agreement_id: e.target.value })} />
                <Field label="Principal (₦)" inputMode="decimal" required value={value.principal} onChange={(e) => funding.set(key, { principal: e.target.value })} />
                <Field label="Agreed return (₦)" inputMode="decimal" hint="Leave blank if none." value={value.agreed_return} onChange={(e) => funding.set(key, { agreed_return: e.target.value })} />
                <Field label="Deployed on" type="date" required value={value.deployed_on} onChange={(e) => funding.set(key, { deployed_on: e.target.value })} />
                <Field label="Repayment due" type="date" required value={value.due_on} onChange={(e) => funding.set(key, { due_on: e.target.value })} />
                {funding.rows.length > 1 && <div><button type="button" className={secondaryButton} onClick={() => funding.remove(key)}>Remove investor</button></div>}
              </FormGrid>
            ))}
            <button type="button" className={secondaryButton} onClick={funding.add}>Add another investor</button>
          </div>
        )}
      </Card>

      <Card title="Milestones">
        <input type="hidden" name="milestones" value={JSON.stringify(milestones.values)} />
        <div className="space-y-4">
          {milestones.rows.map(({ key, value }) => (
            <div key={key} className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
              <Field label="Milestone" required value={value.title} onChange={(e) => milestones.set(key, { title: e.target.value })} />
              <Field label="Due" type="date" required value={value.due_on} onChange={(e) => milestones.set(key, { due_on: e.target.value })} />
              <Field label="Target volume" inputMode="decimal" value={value.target_volume} onChange={(e) => milestones.set(key, { target_volume: e.target.value })} />
              <button type="button" className={secondaryButton} disabled={milestones.rows.length === 1} onClick={() => milestones.remove(key)}>Remove</button>
            </div>
          ))}
          <button type="button" className={secondaryButton} onClick={milestones.add}>Add another milestone</button>
        </div>
      </Card>
    </ActionForm>
  );
}
