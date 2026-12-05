# Validation report

Generated 2026-12-05T14:00:54Z by vtf 0.1.0 (config: `{"families": ["logic", "netlist", "resistor"], "scenes_per_family": 30, "seed": 2026, "pairs": 0.5}`) in 5.29 s.

- Scenes tried: **90**, accepted: **90**, minimal pairs accepted: **50**
- Tasks: **573** over **140** images
- Blind baseline (always answer the most common answer of each question template): **27.2%**

## Rejections by gate

| gate / reason | count |
|---|---|
| (none) | 0 |

## Answer balance per question template

| template | n | distinct answers | majority share |
|---|---|---|---|
| How many junction dots are drawn in the diagram? | 47 | 11 | 23% |
| How many logic gates are in this circuit? | 47 | 8 | 17% |
| How many other terminals are electrically connected to terminal <id>? | 47 | 12 | 23% |
| How many resistors are in this circuit? | 46 | 8 | 20% |
| Ignoring the input values shown, for how many of the # possible input combinations is Y equal to #? | 47 | 11 | 19% |
| Is terminal <id> electrically connected to terminal <id>? (Crossing wires connect only at a junction dot.) Answer yes or no. | 42 | 2 | 52% |
| Two wires that cross are connected only where a junction dot is drawn. How many separate electrical nets are there? Count every wire, including wires connected to nothing. | 47 | 7 | 32% |
| What is the current through <id>, in milliamperes (mA)? | 46 | 42 | 4% |
| What is the equivalent resistance between terminals A and B, in ohms? | 46 | 46 | 2% |
| What is the logic value (# or #) at output Y for the input values shown? | 47 | 2 | 53% |
| What is the output value (# or #) of gate <id>? | 40 | 2 | 57% |
| What type of logic gate is <id>? Answer one of AND, OR, XOR, NAND, NOR, XNOR, NOT. | 25 | 7 | 24% |
| Which resistor dissipates the most power? Answer with its label (e.g. <id>). | 46 | 8 | 30% |

## Gates

G1 schema · G2 determinism (spec + answers re-derived from seed) · G3 byte-identical re-render · G4 no overlapping/out-of-canvas labels · G5 every label implied by the spec is drawn and nothing else · G6 minimal-pair variant changes at least one answer · duplicate scenes rejected.
