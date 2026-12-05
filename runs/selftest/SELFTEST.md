# Validator self-test (fault injection)

Each row injects one known fault into a real task family; the named gate must reject it. The control row is the unmodified family and must be accepted.

## Family: logic · all faults caught: **True**

| gate | injected fault | outcome | caught |
|---|---|---|---|
| control | none (real family) | accepted | yes |
| G1 | solver emits an answer that is not a valid number | G1 number not a fraction | yes |
| G2 | sampler ignores its seed (non-deterministic scenes) | G2 spec not deterministic | yes |
| G3 | renderer adds random pixel noise (image not reproducible) | G3 render not deterministic | yes |
| G4 | two labels drawn on top of each other | G4 overlapping labels: [('A = 1', "A = 1'")]; G5 unexpected labels in image: ["A = 1'"] | yes |
| G5 | image shows a label the spec does not contain (drawn != spec) | G5 unexpected labels in image: ['R99'] | yes |
| G6 | minimal-pair perturbation that changes no answer | G6 perturbation changed no answer | yes |
| dup | sampler returns the same scene every time | duplicate scene | yes |

## Family: netlist · all faults caught: **True**

| gate | injected fault | outcome | caught |
|---|---|---|---|
| control | none (real family) | accepted | yes |
| G1 | solver emits an answer that is not a valid number | G1 number not a fraction | yes |
| G2 | sampler ignores its seed (non-deterministic scenes) | G2 spec not deterministic | yes |
| G3 | renderer adds random pixel noise (image not reproducible) | G3 render not deterministic | yes |
| G4 | two labels drawn on top of each other | G4 overlapping labels: [('A', "A'")]; G5 unexpected labels in image: ["A'"] | yes |
| G5 | image shows a label the spec does not contain (drawn != spec) | G5 unexpected labels in image: ['R99'] | yes |
| G6 | minimal-pair perturbation that changes no answer | G6 perturbation changed no answer | yes |
| dup | sampler returns the same scene every time | duplicate scene | yes |

## Family: resistor · all faults caught: **True**

| gate | injected fault | outcome | caught |
|---|---|---|---|
| control | none (real family) | accepted | yes |
| G1 | solver emits an answer that is not a valid number | G1 number not a fraction | yes |
| G2 | sampler ignores its seed (non-deterministic scenes) | G2 spec not deterministic | yes |
| G3 | renderer adds random pixel noise (image not reproducible) | G3 render not deterministic | yes |
| G4 | two labels drawn on top of each other | G4 overlapping labels: [('R1', "R1'")]; G5 unexpected labels in image: ["R1'"] | yes |
| G5 | image shows a label the spec does not contain (drawn != spec) | G5 unexpected labels in image: ['R99'] | yes |
| G6 | minimal-pair perturbation that changes no answer | G6 perturbation changed no answer | yes |
| dup | sampler returns the same scene every time | duplicate scene | yes |
