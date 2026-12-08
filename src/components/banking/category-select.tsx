import type { CategoryOption } from "@/lib/banking/options";

export function CategorySelect({ options, exclude, ...props }: { options: CategoryOption[]; exclude?: string } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const groups = [...new Set(options.map((o) => o.group))];
  return (
    <select className="pn-input" {...props}>
      <option value="">Choose a category…</option>
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {options.filter((o) => o.group === g && o.id !== exclude).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
