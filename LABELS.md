# LABELS.md: label contract for disc-to-brain

For education and display only. Not a medical device. Not for diagnosis or treatment.

Chosen route: DIPY PyTorch port of SynthSeg (see docs/route-comparison.md). It writes 32 structures plus background (33 values).
The numbers follow the usual FreeSurfer numbering; the names below are our own wording. Machine-readable copy: `labels.json`.

- **Excluded from meshes:** 0 (background) and 24 (cerebrospinal fluid outside the ventricles). Label 24 is the sulcal and outer fluid space; it is not a solid structure to print.
- **Brain volume:** the sum of labels marked "yes" in the last column: cerebral white matter and cortex, cerebellum white matter and cortex, the deep grey structures, and the brainstem. Ventricles (4, 5, 14, 15, 43, 44) and label 24 do not count.
- **No lesion classes.** SynthSeg does not segment lesions, and none are listed here.
- Left and right are the person's own left and right as stored in the image orientation.

| Label | Name | Group | Mesh it | Counts as brain volume |
|---|---|---|---|---|
| 0 | background | background | no (excluded) | no |
| 2 | left cerebral white matter | cerebrum | yes | yes |
| 3 | left cerebral cortex | cerebrum | yes | yes |
| 4 | left lateral ventricle | ventricle | yes | no |
| 5 | left inferior lateral ventricle | ventricle | yes | no |
| 7 | left cerebellum white matter | cerebellum | yes | yes |
| 8 | left cerebellum cortex | cerebellum | yes | yes |
| 10 | left thalamus | deep grey | yes | yes |
| 11 | left caudate | deep grey | yes | yes |
| 12 | left putamen | deep grey | yes | yes |
| 13 | left pallidum | deep grey | yes | yes |
| 14 | third ventricle | ventricle | yes | no |
| 15 | fourth ventricle | ventricle | yes | no |
| 16 | brainstem | brainstem | yes | yes |
| 17 | left hippocampus | deep grey | yes | yes |
| 18 | left amygdala | deep grey | yes | yes |
| 24 | cerebrospinal fluid outside the ventricles | csf | no (excluded) | no |
| 26 | left nucleus accumbens | deep grey | yes | yes |
| 28 | left ventral diencephalon | deep grey | yes | yes |
| 41 | right cerebral white matter | cerebrum | yes | yes |
| 42 | right cerebral cortex | cerebrum | yes | yes |
| 43 | right lateral ventricle | ventricle | yes | no |
| 44 | right inferior lateral ventricle | ventricle | yes | no |
| 46 | right cerebellum white matter | cerebellum | yes | yes |
| 47 | right cerebellum cortex | cerebellum | yes | yes |
| 49 | right thalamus | deep grey | yes | yes |
| 50 | right caudate | deep grey | yes | yes |
| 51 | right putamen | deep grey | yes | yes |
| 52 | right pallidum | deep grey | yes | yes |
| 53 | right hippocampus | deep grey | yes | yes |
| 54 | right amygdala | deep grey | yes | yes |
| 58 | right nucleus accumbens | deep grey | yes | yes |
| 60 | right ventral diencephalon | deep grey | yes | yes |
