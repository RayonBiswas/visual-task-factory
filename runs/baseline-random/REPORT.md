# Evaluation report: random

Package `samples/package-v1` · 573 tasks · conditions: image, text · 2026-12-05 14:00 UTC

## Overall

| | image | text |
|---|---|---|
| all | 17% (573) | 18% (573) |

## By family

| | image | text |
|---|---|---|
| logic | 25% (206) | 28% (206) |
| netlist | 19% (183) | 19% (183) |
| resistor | 7% (184) | 6% (184) |

## By skill

| | image | text |
|---|---|---|
| circuit-tracing | 48% (87) | 52% (87) |
| counting | 9% (140) | 10% (140) |
| boolean-reasoning | 9% (47) | 11% (47) |
| symbol-recognition | 16% (25) | 16% (25) |
| connectivity | 21% (136) | 22% (136) |
| circuit-reasoning | 6% (138) | 4% (138) |

## By difficulty

| | image | text |
|---|---|---|
| 0.0-0.2 | 19% (113) | 18% (113) |
| 0.2-0.4 | 22% (138) | 25% (138) |
| 0.4-0.6 | 15% (105) | 11% (105) |
| 0.6-0.8 | 11% (137) | 18% (137) |
| 0.8-1.0 | 19% (80) | 16% (80) |

## See or think? (same item: image vs text-only)

| outcome | items |
|---|---|
| both right | 38 |
| image right, text wrong | 61 |
| perception failure (text right, image wrong) | 65 |
| reasoning failure (wrong even from text) | 409 |

## Minimal pairs (credit only when base and variant are both right)

| condition | pairs | item accuracy | pair accuracy |
|---|---|---|---|
| image | 97 | 17% | 5% |
| text | 97 | 18% | 5% |

## Error taxonomy (wrong answers matched to a computed mistake)

| family | diagnosed error | count |
|---|---|---|
| logic | unexplained | 215 |
| logic | negation-bubble-misread | 85 |
| logic | input-value-misread | 2 |
| netlist | unexplained | 239 |
| netlist | junction-dot-missed | 29 |
| netlist | every-crossing-read-as-junction | 26 |
| netlist | crossing-read-as-junction | 4 |
| resistor | unexplained | 335 |
| resistor | value-misread (/10) | 4 |
| resistor | topology-confusion (series<->parallel) | 3 |
| resistor | value-misread (x10) | 2 |

## Sample failures (image condition)

| task | truth | model said |
|---|---|---|
| logic-6dc3e4f608f9-q1 | 3 | 10 |
| logic-6dc3e4f608f9-q3 | 2 | 1 |
| logic-970edc97c82d-q0 | 0 | 1 |
| logic-970edc97c82d-q1 | 3 | 10 |
| logic-970edc97c82d-q2 | 1 | 0 |
| logic-970edc97c82d-q3 | 1 | 3 |
| logic-970edc97c82d-v-q0 | 1 | 0 |
| logic-970edc97c82d-v-q1 | 3 | 10 |
| logic-970edc97c82d-v-q3 | 3 | 5 |
| logic-5703ba77e5ee-q0 | 0 | 1 |
| logic-5703ba77e5ee-q1 | 4 | 7 |
| logic-5703ba77e5ee-q3 | 1 | 5 |
| logic-aed1e4264c99-q0 | 1 | 0 |
| logic-aed1e4264c99-q1 | 4 | 1 |
| logic-aed1e4264c99-q3 | 2 | 9 |
