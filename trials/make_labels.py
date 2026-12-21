# SPDX-License-Identifier: Apache-2.0
"""Write labels.json and LABELS.md for the chosen route (DIPY SynthSeg port, 33 labels). Names are our own wording."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
L = [  # (number, name, group)
 (0, "background", "background"),
 (2, "left cerebral white matter", "cerebrum"), (3, "left cerebral cortex", "cerebrum"),
 (4, "left lateral ventricle", "ventricle"), (5, "left inferior lateral ventricle", "ventricle"),
 (7, "left cerebellum white matter", "cerebellum"), (8, "left cerebellum cortex", "cerebellum"),
 (10, "left thalamus", "deep grey"), (11, "left caudate", "deep grey"), (12, "left putamen", "deep grey"),
 (13, "left pallidum", "deep grey"), (14, "third ventricle", "ventricle"), (15, "fourth ventricle", "ventricle"),
 (16, "brainstem", "brainstem"), (17, "left hippocampus", "deep grey"), (18, "left amygdala", "deep grey"),
 (24, "cerebrospinal fluid outside the ventricles", "csf"),
 (26, "left nucleus accumbens", "deep grey"), (28, "left ventral diencephalon", "deep grey"),
 (41, "right cerebral white matter", "cerebrum"), (42, "right cerebral cortex", "cerebrum"),
 (43, "right lateral ventricle", "ventricle"), (44, "right inferior lateral ventricle", "ventricle"),
 (46, "right cerebellum white matter", "cerebellum"), (47, "right cerebellum cortex", "cerebellum"),
 (49, "right thalamus", "deep grey"), (50, "right caudate", "deep grey"), (51, "right putamen", "deep grey"),
 (52, "right pallidum", "deep grey"), (53, "right hippocampus", "deep grey"), (54, "right amygdala", "deep grey"),
 (58, "right nucleus accumbens", "deep grey"), (60, "right ventral diencephalon", "deep grey"),
]
brain_volume = [n for n, _, g in L if g not in ("background", "csf", "ventricle")]
doc = {
 "disclaimer": "For education and display only. Not a medical device. Not for diagnosis or treatment.",
 "route": "DIPY PyTorch port of SynthSeg (dipy commit e602708dabfa30ba154ec176d862b6f1b50f3055)",
 "labels": [{"id": n, "name": nm, "group": g,
             "mesh": not (n == 0 or n == 24)} for n, nm, g in L],
 "excluded_from_meshes": [0, 24],
 "brain_volume_labels": brain_volume,
 "lesion_classes": [],
}
(root / "labels.json").write_text(json.dumps(doc, indent=1) + "\n")
rows = "\n".join(f"| {n} | {nm} | {g} | {'no (excluded)' if n in (0, 24) else 'yes'} | {'yes' if n in brain_volume else 'no'} |" for n, nm, g in L)
(root / "LABELS.md").write_text(f"""# LABELS.md: label contract for disc-to-brain

For education and display only. Not a medical device. Not for diagnosis or treatment.

Chosen route: DIPY PyTorch port of SynthSeg (see docs/route-comparison.md). It writes 32 structures plus background (33 values).
The numbers follow the usual FreeSurfer numbering; the names below are our own wording. Machine-readable copy: `labels.json`.

- **Excluded from meshes:** 0 (background) and 24 (cerebrospinal fluid outside the ventricles). Label 24 is the sulcal and outer fluid space; it is not a solid structure to print.
- **Brain volume:** the sum of labels marked "yes" in the last column: cerebral white matter and cortex, cerebellum white matter and cortex, the deep grey structures, and the brainstem. Ventricles (4, 5, 14, 15, 43, 44) and label 24 do not count.
- **No lesion classes.** SynthSeg does not segment lesions, and none are listed here.
- Left and right are the person's own left and right as stored in the image orientation.

| Label | Name | Group | Mesh it | Counts as brain volume |
|---|---|---|---|---|
{rows}
""")
print(len(L), "labels written; brain volume labels:", len(brain_volume))
