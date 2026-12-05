# Evaluation report: blind-majority

Package `samples/package-v1` · 573 tasks · conditions: image, text · 2026-12-05 14:00 UTC

## Overall

| | image | text |
|---|---|---|
| all | 27% (573) | 27% (573) |

## By family

| | image | text |
|---|---|---|
| logic | 34% (206) | 34% (206) |
| netlist | 32% (183) | 32% (183) |
| resistor | 14% (184) | 14% (184) |

## By skill

| | image | text |
|---|---|---|
| circuit-tracing | 55% (87) | 55% (87) |
| boolean-reasoning | 19% (47) | 19% (47) |
| counting | 20% (140) | 20% (140) |
| symbol-recognition | 24% (25) | 24% (25) |
| connectivity | 35% (136) | 35% (136) |
| circuit-reasoning | 12% (138) | 12% (138) |

## By difficulty

| | image | text |
|---|---|---|
| 0.0-0.2 | 24% (113) | 24% (113) |
| 0.2-0.4 | 44% (138) | 44% (138) |
| 0.4-0.6 | 20% (105) | 20% (105) |
| 0.6-0.8 | 20% (137) | 20% (137) |
| 0.8-1.0 | 25% (80) | 25% (80) |

## See or think? (same item: image vs text-only)

| outcome | items |
|---|---|
| both right | 156 |
| reasoning failure (wrong even from text) | 417 |

## Minimal pairs (credit only when base and variant are both right)

| condition | pairs | item accuracy | pair accuracy |
|---|---|---|---|
| image | 97 | 27% | 0% |
| text | 97 | 27% | 0% |

## Error taxonomy (wrong answers matched to a computed mistake)

| family | diagnosed error | count |
|---|---|---|
| logic | unexplained | 192 |
| logic | negation-bubble-misread | 76 |
| logic | input-value-misread | 2 |
| netlist | unexplained | 174 |
| netlist | junction-dot-missed | 56 |
| netlist | crossing-read-as-junction | 18 |
| resistor | unexplained | 300 |
| resistor | value-misread (/10) | 10 |
| resistor | value-misread (x10) | 6 |

## Sample failures (image condition)

| task | truth | model said |
|---|---|---|
| logic-6dc3e4f608f9-q0 | 1 | 0 |
| logic-970edc97c82d-q1 | 3 | 4 |
| logic-970edc97c82d-q3 | 1 | 2 |
| logic-970edc97c82d-v-q0 | 1 | 0 |
| logic-970edc97c82d-v-q1 | 3 | 4 |
| logic-970edc97c82d-v-q2 | 0 | 1 |
| logic-970edc97c82d-v-q3 | 3 | 2 |
| logic-5703ba77e5ee-q2 | 0 | 1 |
| logic-5703ba77e5ee-q3 | 1 | 2 |
| logic-aed1e4264c99-q0 | 1 | 0 |
| logic-aed1e4264c99-v-q2 | 0 | 1 |
| logic-3f0002e1a9ab-q1 | 3 | 4 |
| logic-3f0002e1a9ab-q2 | 0 | 1 |
| logic-0ab503588a64-q0 | 1 | 0 |
| logic-0ab503588a64-q1 | 3 | 4 |
