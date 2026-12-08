// Suggesting a category for a bank line. Three sources, in order:
//   1. the company's own bank rules;
//   2. history: what this payee was categorized as before (the books learn from you);
//   3. a built-in list of well-known merchants and words.

const NOISE = new Set(["pos", "debit", "credit", "card", "purchase", "payment", "visa", "mastercard", "mc", "ach", "online", "transfer", "recurring", "withdrawal", "deposit", "ref", "id", "inc", "llc", "ltd", "co", "the", "www", "com", "txn", "trx", "sq", "tst", "pp", "paypal", "from", "and", "for", "monthly", "charge", "service", "fee", "fees"]);

/** "POS DEBIT 0412 STARBUCKS #1234 SEATTLE WA" → "starbucks": the first meaningful word (two if it is very short). */
export function payeeKey(description: string): string {
  const words = description
    .toLowerCase()
    .replace(/[*#]/g, " ")
    .replace(/[^a-z& ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !NOISE.has(w));
  if (words.length === 0) return "";
  return words[0].length <= 3 && words[1] ? `${words[0]} ${words[1]}` : words[0];
}

/** A tidy display name for the payee, from its key. */
export function payeeName(description: string): string {
  const key = payeeKey(description);
  return key ? key.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : "";
}

/** Well-known merchants and words → the detail type of the account they usually belong to. */
const KEYWORDS: [RegExp, string][] = [
  [/\b(aws|amazon web services|google ?(cloud|workspace|gsuite)|microsoft|office ?365|adobe|github|gitlab|netlify|vercel|heroku|digitalocean|slack|zoom|notion|atlassian|dropbox|figma|openai|anthropic|shopify|squarespace|wix|godaddy|namecheap|mailchimp|hubspot|intuit|canva|1password|cloudflare)\b/i, "Software"],
  [/\b(uber|lyft|taxi|airline|airlines|delta|united|american air|southwest|ryanair|easyjet|emirates|qatar|pia|hotel|marriott|hilton|hyatt|airbnb|booking\.com|expedia|amtrak|train|parking|toll)\b/i, "Travel"],
  [/\b(facebook ads|fb ads|meta ads|google ads|adwords|linkedin ads|twitter ads|x ads|tiktok ads|yelp|advertis)/i, "Advertising"],
  [/\b(electric|power|energy|water|gas co|utility|utilities|comcast|xfinity|verizon|at&t|att|t-mobile|tmobile|spectrum|internet|telecom|ptcl|k-electric)\b/i, "Utilities"],
  [/\b(rent|lease|landlord|wework|regus)\b/i, "Rent or lease"],
  [/\b(service charge|monthly fee|account fee|overdraft|wire fee|bank fee|interest charge|stripe fee|paypal fee|fee)\b/i, "Bank charges"],
  [/\b(insurance|geico|allstate|state farm|progressive|hiscox)\b/i, "Insurance"],
  [/\b(staples|office depot|officemax|ikea|best buy|stationery)\b/i, "Office expenses"],
  [/\b(upwork|fiverr|contractor|freelanc)/i, "Contractors"],
  [/\b(attorney|legal|law firm|cpa|accountant|accounting|bookkeep|notary)\b/i, "Legal & professional"],
];

export function keywordDetailType(description: string): string | null {
  for (const [re, detail] of KEYWORDS) if (re.test(description)) return detail;
  return null;
}

export interface RuleLike {
  id: string;
  bankAccountId: string | null;
  direction: "ANY" | "IN" | "OUT";
  contains: string;
  amountMin: bigint | null; // compared with the absolute amount
  amountMax: bigint | null;
  isActive: boolean;
}

export function ruleMatches(rule: RuleLike, txn: { accountId: string; description: string; amount: bigint }): boolean {
  if (!rule.isActive) return false;
  if (rule.bankAccountId && rule.bankAccountId !== txn.accountId) return false;
  if (rule.direction === "IN" && txn.amount < 0n) return false;
  if (rule.direction === "OUT" && txn.amount > 0n) return false;
  const abs = txn.amount < 0n ? -txn.amount : txn.amount;
  if (rule.amountMin !== null && abs < rule.amountMin) return false;
  if (rule.amountMax !== null && abs > rule.amountMax) return false;
  return txn.description.toLowerCase().includes(rule.contains.trim().toLowerCase());
}
