# Evaluation report: random

Package `samples/package-v1` · 573 tasks · conditions: image, text · 2026-12-05 14:02 UTC

## Overall

| | image | text |
|---|---|---|
| all | 18% (573) | 17% (573) |

## By family

| | image | text |
|---|---|---|
| logic | 29% (206) | 26% (206) |
| netlist | 15% (183) | 16% (183) |
| resistor | 9% (184) | 9% (184) |

## By skill

| | image | text |
|---|---|---|
| circuit-tracing | 55% (87) | 47% (87) |
| boolean-reasoning | 9% (47) | 6% (47) |
| counting | 9% (140) | 9% (140) |
| symbol-recognition | 8% (25) | 16% (25) |
| connectivity | 18% (136) | 20% (136) |
| circuit-reasoning | 9% (138) | 9% (138) |

## By difficulty

| | image | text |
|---|---|---|
| 0.0-0.2 | 18% (113) | 19% (113) |
| 0.2-0.4 | 21% (138) | 24% (138) |
| 0.4-0.6 | 10% (105) | 7% (105) |
| 0.6-0.8 | 14% (137) | 15% (137) |
| 0.8-1.0 | 29% (80) | 22% (80) |

## See or think? (same item: image vs text-only)

| outcome | items |
|---|---|
| both right | 38 |
| image right, text wrong | 64 |
| perception failure (text right, image wrong) | 62 |
| reasoning failure (wrong even from text) | 409 |

## Minimal pairs (credit only when base and variant are both right)

| condition | pairs | item accuracy | pair accuracy |
|---|---|---|---|
| image | 97 | 18% | 6% |
| text | 97 | 17% | 6% |

## Error taxonomy (wrong answers matched to a computed mistake)

| family | diagnosed error | count |
|---|---|---|
| logic | unexplained | 215 |
| logic | negation-bubble-misread | 83 |
| logic | input-value-misread | 2 |
| netlist | unexplained | 240 |
| netlist | every-crossing-read-as-junction | 34 |
| netlist | junction-dot-missed | 29 |
| netlist | crossing-read-as-junction | 6 |
| resistor | unexplained | 326 |
| resistor | value-misread (x10) | 4 |
| resistor | value-misread (/10) | 3 |
| resistor | topology-confusion (series<->parallel) | 2 |

## Sample failures (image condition)

| task | truth | model said |
|---|---|---|
| logic-6dc3e4f608f9-q0 | 1 | 0 |
| logic-970edc97c82d-q1 | 3 | 7 |
| logic-970edc97c82d-q3 | 1 | 9 |
| logic-970edc97c82d-v-q1 | 3 | 4 |
| logic-970edc97c82d-v-q2 | 0 | 1 |
| logic-970edc97c82d-v-q3 | 3 | 9 |
| logic-5703ba77e5ee-q1 | 4 | 7 |
| logic-5703ba77e5ee-q3 | 1 | 6 |
| logic-aed1e4264c99-q1 | 4 | 2 |
| logic-aed1e4264c99-q3 | 2 | 8 |
| logic-aed1e4264c99-v-q0 | 0 | 1 |
| logic-aed1e4264c99-v-q1 | 4 | 2 |
| logic-aed1e4264c99-v-q2 | 0 | 1 |
| logic-aed1e4264c99-v-q3 | 2 | 9 |
| logic-3f0002e1a9ab-q0 | 0 | 1 |
