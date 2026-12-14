// The words of the emails that go to customers. Links point at the customer's private page.
import { formatDate } from "../dates";
import { formatAmount } from "../money";
import { render } from "./templates";

export function invoiceEmail(o: { company: string; customer: string; number: string; total: bigint; open: bigint; currency: string; dueDate: Date; link: string; note?: string; reminder?: boolean }) {
  const due = formatAmount(o.open, o.currency, { symbol: true });
  const overdue = o.dueDate < new Date();
  const subject = o.reminder
    ? `${overdue ? "Overdue: " : "Reminder: "}invoice ${o.number} from ${o.company} (${due} due)`
    : `Invoice ${o.number} from ${o.company}`;
  const intro = o.reminder
    ? `This is a friendly reminder that invoice ${o.number} has ${due} ${overdue ? `still open. It was due on ${formatDate(o.dueDate)}.` : `due on ${formatDate(o.dueDate)}.`}`
    : `Here is invoice ${o.number} for ${formatAmount(o.total, o.currency, { symbol: true })}, due on ${formatDate(o.dueDate)}.`;
  return {
    subject,
    ...render({
      heading: o.reminder ? `Invoice ${o.number}: ${due} due` : `Invoice ${o.number}`,
      paragraphs: [`Hello ${o.customer},`, intro, ...(o.note ? [o.note] : []), `Thank you,\n${o.company}`],
      button: { label: "View and print the invoice", url: o.link },
      footer: `The link opens your private page with ${o.company}, showing your invoices and statement.`,
    }),
  };
}

export function statementEmail(o: { company: string; customer: string; balance: bigint; currency: string; link: string; note?: string }) {
  return {
    subject: `Your statement from ${o.company}`,
    ...render({
      heading: "Your account statement",
      paragraphs: [`Hello ${o.customer},`, `Your balance with ${o.company} is ${formatAmount(o.balance, o.currency, { symbol: true })}. The statement shows every invoice, payment and credit.`, ...(o.note ? [o.note] : []), `Thank you,\n${o.company}`],
      button: { label: "View your statement", url: o.link },
    }),
  };
}
