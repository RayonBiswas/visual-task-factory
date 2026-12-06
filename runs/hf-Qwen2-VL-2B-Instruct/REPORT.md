# Evaluation report: hf-Qwen2-VL-2B-Instruct

Package `samples/package-v1` · 126 tasks · conditions: image, text · 2026-12-06 06:32 UTC

## Overall

| | image | text |
|---|---|---|
| all | 37% (126) | 37% (126) |

## By family

| | image | text |
|---|---|---|
| logic | 29% (42) | 50% (42) |
| netlist | 48% (44) | 27% (44) |
| resistor | 32% (40) | 35% (40) |

## By skill

| | image | text |
|---|---|---|
| circuit-tracing | 44% (18) | 44% (18) |
| counting | 61% (31) | 68% (31) |
| boolean-reasoning | 10% (10) | 10% (10) |
| connectivity | 45% (33) | 33% (33) |
| circuit-reasoning | 10% (30) | 13% (30) |
| symbol-recognition | 0% (4) | 50% (4) |

## By difficulty

| | image | text |
|---|---|---|
| 0.0-0.2 | 44% (36) | 44% (36) |
| 0.2-0.4 | 32% (31) | 35% (31) |
| 0.4-0.6 | 19% (21) | 29% (21) |
| 0.6-0.8 | 42% (33) | 36% (33) |
| 0.8-1.0 | 40% (5) | 40% (5) |

## See or think? (same item: image vs text-only)

| outcome | items |
|---|---|
| both right | 30 |
| image right, text wrong | 16 |
| perception failure (text right, image wrong) | 17 |
| reasoning failure (wrong even from text) | 63 |

## Minimal pairs (credit only when base and variant are both right)

| condition | pairs | item accuracy | pair accuracy |
|---|---|---|---|
| image | 20 | 37% | 0% |
| text | 20 | 37% | 0% |

## Error taxonomy (wrong answers matched to a computed mistake)

| family | diagnosed error | count |
|---|---|---|
| logic | unexplained | 31 |
| logic | negation-bubble-misread | 20 |
| netlist | unexplained | 39 |
| netlist | junction-dot-missed | 14 |
| netlist | crossing-read-as-junction | 2 |
| resistor | unexplained | 52 |
| resistor | value-misread (/10) | 1 |

## Sample failures (image condition)

| task | truth | model said |
|---|---|---|
| logic-fe9111d74bd1-q1 | 3 | 4 |
| logic-fe9111d74bd1-q2 | 1 | 0 |
| logic-fe9111d74bd1-q3 | 4 | 3 |
| logic-fe9111d74bd1-v-q0 | 0 | 1 |
| logic-fe9111d74bd1-v-q1 | 3 | 4 |
| logic-fe9111d74bd1-v-q2 | 1 | 0 |
| resistor-d02c14aa6b59-q0 | 51 ohm | 17 |
| resistor-d02c14aa6b59-q2 | 98.04 mA | 1.0 |
| resistor-d02c14aa6b59-v-q0 | 232 ohm | 100 |
| resistor-d02c14aa6b59-v-q2 | 21.55 mA | 100 |
| logic-5703ba77e5ee-q0 | 0 | 1 |
| logic-5703ba77e5ee-q1 | 4 | 5 |
| logic-5703ba77e5ee-q3 | 1 | 3 |
| netlist-eb38ce90bc56-q0 | 3 | 4 |
| netlist-eb38ce90bc56-q1 | True | No |
