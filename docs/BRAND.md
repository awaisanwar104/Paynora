# Paynora — Brand and Design System

Paynora's look is deliberately different from QuickBooks (whose identity is built on green).
Paynora uses **deep indigo with a mint accent**: trustworthy, modern and calm.

## Colour palette

| Token | Hex | Use |
|---|---|---|
| `brand-900` (Midnight) | `#0E1330` | Sidebar, headings, dark surfaces |
| `brand-700` | `#2A2F9E` | Hover and pressed states |
| `brand-600` (Paynora Indigo) | `#3B3FD8` | Primary buttons, links, active nav |
| `brand-100` | `#E6E7FB` | Selected rows, subtle highlights |
| `accent-500` (Mint) | `#14C8A0` | Success, "paid", positive cash, key accents |
| `accent-100` | `#D7F7EF` | Success backgrounds |
| `warning-500` (Amber) | `#F5A524` | Due soon, needs review |
| `danger-500` (Coral) | `#E5484D` | Overdue, errors, negative balances |
| `ink-900` | `#111827` | Body text |
| `ink-500` | `#6B7280` | Secondary text |
| `line` | `#E5E7EB` | Borders and dividers |
| `surface` | `#F7F8FC` | App background |
| `white` | `#FFFFFF` | Cards |

Dark mode: background `#0B0F24`, cards `#141A38`, the same indigo and mint accents.

## Typography

- Headings, page titles and brand name: **Merriweather** (serif, 700/900)
- Body text, labels, forms and tables: **Inter** (400/500/600)
- Numbers and amounts: Inter with tabular figures (`font-variant-numeric: tabular-nums`)
- Code and IDs: **JetBrains Mono**

| Style | Font | Size / line height | Weight |
|---|---|---|---|
| display | Merriweather | 40 / 52 | 900 |
| h1 | Merriweather | 28 / 38 | 700 |
| h2 | Merriweather | 20 / 30 | 700 |
| h3 | Merriweather | 16 / 24 | 700 |
| body | Inter | 14 / 20 | 400 |
| label | Inter | 13 / 18 | 500 |
| amount-xl | Inter (tabular) | 32 / 40 | 600 |

## Principles

1. Numbers first: amounts are right-aligned, tabular and easy to scan.
2. One primary action per screen (indigo button); everything else is secondary.
3. Status always uses colour plus a label (never colour alone, for accessibility).
4. Generous whitespace, 8px spacing grid, 12px card radius, soft shadows.
5. Keyboard first: every screen is usable without a mouse; ⌘K opens the command palette.

## Logo direction

Wordmark "paynora" in lowercase, Inter Bold with tight tracking. The mark is a rounded
square in Paynora Indigo containing a mint upward "flow" stroke, suggesting money moving
forward.
