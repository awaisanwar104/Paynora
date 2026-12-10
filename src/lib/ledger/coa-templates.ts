import type { AccountTypeName } from "./validate";

export interface TemplateAccount {
  code: string;
  name: string;
  type: AccountTypeName;
  detailType: string;
  isSystem?: boolean;
}

/** Default chart of accounts every new company starts with. */
const BASE: TemplateAccount[] = [
  // Assets 1000–1999
  { code: "1000", name: "Cash on hand", type: "ASSET", detailType: "Cash" },
  { code: "1010", name: "Business checking", type: "ASSET", detailType: "Bank" },
  { code: "1020", name: "Savings", type: "ASSET", detailType: "Bank" },
  { code: "1100", name: "Accounts receivable", type: "ASSET", detailType: "Accounts receivable", isSystem: true },
  { code: "1200", name: "Inventory", type: "ASSET", detailType: "Inventory" },
  { code: "1300", name: "Prepaid expenses", type: "ASSET", detailType: "Other current asset" },
  { code: "1500", name: "Equipment", type: "ASSET", detailType: "Fixed asset" },
  { code: "1510", name: "Accumulated depreciation", type: "ASSET", detailType: "Fixed asset" },
  // Liabilities 2000–2999
  { code: "2000", name: "Accounts payable", type: "LIABILITY", detailType: "Accounts payable", isSystem: true },
  { code: "2100", name: "Credit card", type: "LIABILITY", detailType: "Credit card" },
  { code: "2200", name: "Sales tax payable", type: "LIABILITY", detailType: "Tax payable", isSystem: true },
  { code: "2300", name: "Payroll liabilities", type: "LIABILITY", detailType: "Payroll liability" },
  { code: "2500", name: "Loans payable", type: "LIABILITY", detailType: "Long-term liability" },
  // Equity 3000–3999
  { code: "3000", name: "Owner's equity", type: "EQUITY", detailType: "Owner's equity" },
  { code: "3100", name: "Owner's draws", type: "EQUITY", detailType: "Owner's draws" },
  { code: "3900", name: "Retained earnings", type: "EQUITY", detailType: "Retained earnings", isSystem: true },
  { code: "3999", name: "Opening balance equity", type: "EQUITY", detailType: "Opening balance equity", isSystem: true },
  // Income 4000–4999
  { code: "4000", name: "Sales", type: "INCOME", detailType: "Sales" },
  { code: "4100", name: "Services", type: "INCOME", detailType: "Service income" },
  { code: "4900", name: "Other income", type: "INCOME", detailType: "Other income" },
  // Expenses 5000–6999
  { code: "5000", name: "Cost of goods sold", type: "EXPENSE", detailType: "Cost of sales" },
  { code: "6000", name: "Advertising & marketing", type: "EXPENSE", detailType: "Advertising" },
  { code: "6100", name: "Bank fees", type: "EXPENSE", detailType: "Bank charges" },
  { code: "6200", name: "Insurance", type: "EXPENSE", detailType: "Insurance" },
  { code: "6300", name: "Office supplies", type: "EXPENSE", detailType: "Office expenses" },
  { code: "6400", name: "Professional fees", type: "EXPENSE", detailType: "Legal & professional" },
  { code: "6500", name: "Rent", type: "EXPENSE", detailType: "Rent or lease" },
  { code: "6600", name: "Software & subscriptions", type: "EXPENSE", detailType: "Software" },
  { code: "6700", name: "Travel", type: "EXPENSE", detailType: "Travel" },
  { code: "6800", name: "Utilities", type: "EXPENSE", detailType: "Utilities" },
  { code: "6900", name: "Wages & salaries", type: "EXPENSE", detailType: "Payroll expenses" },
  { code: "6910", name: "Payroll taxes", type: "EXPENSE", detailType: "Payroll expenses" },
];

const INDUSTRY_EXTRAS: Record<string, TemplateAccount[]> = {
  Retail: [
    { code: "4010", name: "Online sales", type: "INCOME", detailType: "Sales" },
    { code: "5100", name: "Shipping & delivery", type: "EXPENSE", detailType: "Cost of sales" },
  ],
  Services: [
    { code: "4110", name: "Consulting income", type: "INCOME", detailType: "Service income" },
    { code: "6410", name: "Subcontractors", type: "EXPENSE", detailType: "Contractors" },
  ],
  Restaurant: [
    { code: "4020", name: "Food sales", type: "INCOME", detailType: "Sales" },
    { code: "4030", name: "Beverage sales", type: "INCOME", detailType: "Sales" },
    { code: "5010", name: "Food costs", type: "EXPENSE", detailType: "Cost of sales" },
  ],
  Construction: [
    { code: "4120", name: "Contract income", type: "INCOME", detailType: "Service income" },
    { code: "5020", name: "Materials", type: "EXPENSE", detailType: "Cost of sales" },
    { code: "5030", name: "Subcontractors", type: "EXPENSE", detailType: "Cost of sales" },
  ],
};

export const INDUSTRIES = ["General", "Retail", "Services", "Restaurant", "Construction"] as const;

export function chartTemplate(industry?: string | null): TemplateAccount[] {
  const extras = (industry && INDUSTRY_EXTRAS[industry]) || [];
  return [...BASE, ...extras].sort((a, b) => a.code.localeCompare(b.code));
}
