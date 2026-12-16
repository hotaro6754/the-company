# Economy

Three separate books, never mixed:
- **Coins (CR):** spendable, fictional. Claim on resources inside a budget the founder sets.
- **Reputation:** per employee per task type, from accepted vs rejected work. Decides routing and how
  often the founder must check that employee.
- **Real spend:** the founder's plan quota. Only the founder controls it.

Every coin movement is a row in `engine/company.db` (append-only). The office shows the same rows.

## Earning
| Event | Coins |
|---|---|
| Work order accepted | escrow released: base x quality (0.8-1.2) |
| Accepted first pass | +15% of base |
| Your research/skill reused by another employee | +10 royalty each time |
| Critic catches a real defect (founder confirms) | +10 |
| Valid pushback on a work order | +15 |
| Direction wins a tournament | the pot |
| Founder recognition | founder's choice |

Efficiency bonus: only if deterministic checks pass, max 5% of base, measured against the median for
that task type.

## Losing
| Offence | Coins |
|---|---|
| Work rejected | escrow forfeited |
| Proposing something on the Wall | -50 |
| Uncited factual claim found by review | -10 each |
| Confident claim proven wrong | -20 |
| Handoff missing required fields | -5 |
| Critic approved work the founder rejects | -20 (Critic) |
| Founder had to repeat something this employee should have known | -25 |

"Not sure" is never fined. Balances never go below zero.

## Probation
At 0 coins, or 3 rejections in a row:
- reputation reset to "low trust": the founder sees 100% of its work;
- cheaper model tier;
- one retraining order (replay a past failed order against the ledger) before real work again.
Lessons stay in `memory.md`. A charter can be retired; its lessons are never deleted.

## Spending (needs founder budget)
| Item | Coins |
|---|---|
| Bigger context for next order | 100 |
| Higher model tier for one order | 250 |
| Extra knowledge shelf for one order | 75 |
| Consult another department | 125 |
| Desk cosmetics | 20-200 |

## Trust (replaces levels)
Trust = accepted / total over the last 10 orders of that task type, shrunk toward 50% when there are
few orders. Founder review rate: trust < 70% sees all, 70-90% sees half, > 90% sees 1 in 5. Any
rejection drops that employee back to "sees all" for its next order.

## Recognition
- **Hall of Fame:** best accepted work each month with the founder's quote; employee of the month;
  longest streak without touching the Wall.
- **The Wall:** every rejected direction, the founder's exact words, its scope.
- **Counters on the office wall:** times the founder repeated himself this week; taste accuracy
  (Critic's verdict predictions that came true).
