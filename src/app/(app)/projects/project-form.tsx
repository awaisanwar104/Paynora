"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { saveProjectAction } from "./actions";

type P = { id: string; name: string; customerId: string; hourlyRate: string; budget: string; notes: string; status: string };

export function ProjectForm({ customers, project, customerId }: { customers: { id: string; displayName: string }[]; project?: P; customerId?: string }) {
  const [state, action] = useActionState(saveProjectAction, undefined);
  const v = (k: keyof P, d = "") => state?.values?.[k] ?? project?.[k] ?? d;
  return (
    <form action={action} className="pn-card grid gap-5 p-6 md:grid-cols-2">
      {project && <input type="hidden" name="id" value={project.id} />}
      <div className="md:col-span-2"><FormMessage state={state} /></div>
      <div>
        <label className="pn-label" htmlFor="name">Project name</label>
        <input className="pn-input" id="name" name="name" required maxLength={100} defaultValue={v("name")} placeholder="Website redesign" />
      </div>
      <div>
        <label className="pn-label" htmlFor="customerId">Customer <span className="font-normal text-muted">(optional)</span></label>
        <select className="pn-input" id="customerId" name="customerId" defaultValue={v("customerId", customerId)}>
          <option value="">Internal project</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
        </select>
      </div>
      <div>
        <label className="pn-label" htmlFor="hourlyRate">Billing rate per hour <span className="font-normal text-muted">(optional)</span></label>
        <input className="pn-input" id="hourlyRate" name="hourlyRate" inputMode="decimal" defaultValue={v("hourlyRate")} placeholder="120.00" />
        <p className="pn-hint">Used for billable time on this project.</p>
      </div>
      <div>
        <label className="pn-label" htmlFor="budget">Budget <span className="font-normal text-muted">(optional)</span></label>
        <input className="pn-input" id="budget" name="budget" inputMode="decimal" defaultValue={v("budget")} />
      </div>
      <div className="md:col-span-2">
        <label className="pn-label" htmlFor="notes">Notes <span className="font-normal text-muted">(optional)</span></label>
        <textarea className="pn-input" id="notes" name="notes" rows={2} defaultValue={v("notes")} />
      </div>
      {project && (
        <label className="flex items-center gap-2 md:col-span-2"><input type="checkbox" name="status" value="COMPLETED" defaultChecked={project.status === "COMPLETED"} /> Completed (no new time, invoices or costs)</label>
      )}
      <div className="md:col-span-2"><SubmitButton>{project ? "Save project" : "Create project"}</SubmitButton></div>
    </form>
  );
}
