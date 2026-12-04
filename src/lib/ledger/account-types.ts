import type { AccountTypeName } from "./validate";

export const ACCOUNT_TYPES: { value: AccountTypeName; label: string; codeRange: string; details: string[] }[] = [
  { value: "ASSET", label: "Assets", codeRange: "1000–1999", details: ["Bank", "Cash", "Accounts receivable", "Inventory", "Other current asset", "Fixed asset", "Other asset"] },
  { value: "LIABILITY", label: "Liabilities", codeRange: "2000–2999", details: ["Accounts payable", "Credit card", "Tax payable", "Payroll liability", "Other current liability", "Long-term liability"] },
  { value: "EQUITY", label: "Equity", codeRange: "3000–3999", details: ["Owner's equity", "Owner's draws", "Retained earnings", "Opening balance equity", "Other equity"] },
  { value: "INCOME", label: "Income", codeRange: "4000–4999", details: ["Sales", "Service income", "Other income"] },
  { value: "EXPENSE", label: "Expenses", codeRange: "5000–6999", details: ["Cost of sales", "Advertising", "Bank charges", "Contractors", "Insurance", "Legal & professional", "Office expenses", "Payroll expenses", "Rent or lease", "Software", "Travel", "Utilities", "Other expense"] },
];

export const TYPE_LABEL: Record<AccountTypeName, string> = {
  ASSET: "Asset", LIABILITY: "Liability", EQUITY: "Equity", INCOME: "Income", EXPENSE: "Expense",
};
