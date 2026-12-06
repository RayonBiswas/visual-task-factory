# Evaluation report: hf-SmolVLM-500M-Instruct

Package `samples/package-v1` · 126 tasks · conditions: image, text · 2026-12-06 05:57 UTC

## Overall

| | image | text |
|---|---|---|
| all | 21% (126) | 30% (126) |

## By family

| | image | text |
|---|---|---|
| logic | 33% (42) | 43% (42) |
| netlist | 16% (44) | 34% (44) |
| resistor | 15% (40) | 12% (40) |

## By skill

| | image | text |
|---|---|---|
| circuit-tracing | 44% (18) | 39% (18) |
| counting | 23% (31) | 48% (31) |
| boolean-reasoning | 10% (10) | 10% (10) |
| connectivity | 21% (33) | 36% (33) |
| circuit-reasoning | 13% (30) | 7% (30) |
| symbol-recognition | 0% (4) | 25% (4) |

## By difficulty

| | image | text |
|---|---|---|
| 0.0-0.2 | 33% (36) | 39% (36) |
| 0.2-0.4 | 26% (31) | 29% (31) |
| 0.4-0.6 | 10% (21) | 19% (21) |
| 0.6-0.8 | 12% (33) | 30% (33) |
| 0.8-1.0 | 20% (5) | 20% (5) |

## See or think? (same item: image vs text-only)

| outcome | items |
|---|---|
| both right | 16 |
| image right, text wrong | 11 |
| perception failure (text right, image wrong) | 22 |
| reasoning failure (wrong even from text) | 77 |

## Minimal pairs (credit only when base and variant are both right)

| condition | pairs | item accuracy | pair accuracy |
|---|---|---|---|
| image | 20 | 21% | 5% |
| text | 20 | 30% | 0% |

## Error taxonomy (wrong answers matched to a computed mistake)

| family | diagnosed error | count |
|---|---|---|
| logic | unexplained | 37 |
| logic | negation-bubble-misread | 15 |
| netlist | unexplained | 42 |
| netlist | every-crossing-read-as-junction | 12 |
| netlist | junction-dot-missed | 10 |
| netlist | crossing-read-as-junction | 2 |
| resistor | unexplained | 65 |
| resistor | value-misread (/10) | 2 |
| resistor | value-misread (x10) | 2 |

## Sample failures (image condition)

| task | truth | model said |
|---|---|---|
| logic-fe9111d74bd1-q3 | 4 | 1. |
| logic-fe9111d74bd1-v-q2 | 1 | 0. |
| logic-fe9111d74bd1-v-q3 | 3 | B=1. |
| netlist-e99603149066-q1 | False | Yes. |
| netlist-e99603149066-q2 | 2 | 0 |
| netlist-e99603149066-q3 | 3 | 4 |
| resistor-d02c14aa6b59-q0 | 51 ohm | 5 V applied between A and B. |
| resistor-d02c14aa6b59-q2 | 98.04 mA | 39.0. |
| resistor-d02c14aa6b59-v-q0 | 232 ohm | 5 V applied between A and B. |
| resistor-d02c14aa6b59-v-q2 | 21.55 mA | 220.0. |
| logic-5703ba77e5ee-q0 | 0 | 1. |
| logic-5703ba77e5ee-q1 | 4 | 3 |
| logic-5703ba77e5ee-q2 | 0 | 1. |
| netlist-eb38ce90bc56-q0 | 3 | 4. |
| netlist-eb38ce90bc56-q1 | True | No. |
