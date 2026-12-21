#!/bin/bash
# SPDX-License-Identifier: Apache-2.0
# Measured runs, strictly one at a time. Records other containers' CPU% (docker stats) every 5 s during each run.
# usage: run_measured.sh   (from the repo root; weights already fetched; public T1 in testdata/)
export MSYS_NO_PATHCONV=1
P=$(pwd -W); L=out/trials/measure; mkdir -p $L
COMMON="--rm --network none --cpuset-cpus=0-3"
run() { # name, extra docker args, image, command...
  name=$1; extra=$2; image=$3; shift 3
  case $image in *standalone) VOLS=$STD_V;; *) VOLS=$DIP_V;; esac
  ( while true; do echo "--- $(date +%T)"; docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' 2>/dev/null | grep -v dtb-p0; sleep 5; done ) > $L/$name.others.txt &
  S=$!
  docker run $COMMON $VOLS $extra "$image" "$@" > $L/$name.log 2>&1
  echo "rc=$?" >> $L/$name.log
  kill $S 2>/dev/null; wait $S 2>/dev/null
  echo "$name: $(grep MEASURE $L/$name.log)"
}
STD_V="-v $P/weights/standalone:/opt/synthseg/models:ro -v $P/out/trials:/in:ro -v $P/testdata:/full:ro -v $P/out/trials:/out -v $P/trials:/t:ro"
DIP_V="-v $P/weights/dipy:/w:ro -v $P/testdata:/in:ro -v $P/out/trials:/out -v $P/trials:/t:ro"
SS="python /t/measure.py python scripts/commands/SynthSeg_predict.py --v1 --cpu"
BOX="12 164 45 234 47 203"
for cfg in "box1:1:" "box4:4:" "box4m6:4:--memory=6g --memory-swap=6g"; do
  IFS=: read tag thr mem <<< "$cfg"
  run std_$tag "$mem" dtb-p0-trial-standalone $SS --i /in/t1_box.nii.gz --o /out/m_std_$tag.nii.gz --threads $thr --crop 160 192 160
done
run std_full4 "" dtb-p0-trial-standalone $SS --i /full/t1.nii.gz --o /out/m_std_full4.nii.gz --threads 4
run std_full4m6 "--memory=6g --memory-swap=6g" dtb-p0-trial-standalone $SS --i /full/t1.nii.gz --o /out/m_std_full4m6.nii.gz --threads 4
for cfg in "box1:1:" "box4:4:" "box4m6:4:--memory=6g --memory-swap=6g"; do
  IFS=: read tag thr mem <<< "$cfg"
  run dipy_$tag "$mem" dtb-p0-trial-dipy python /t/measure.py python /t/dipy/run_dipy.py /in/t1.nii.gz /out/m_dipy_$tag.nii.gz /w/synthseg_model_weights.pth $thr $BOX
done
run dipy_full4 "" dtb-p0-trial-dipy python /t/measure.py python /t/dipy/run_dipy.py /in/t1.nii.gz /out/m_dipy_full4.nii.gz /w/synthseg_model_weights.pth 4
run dipy_full4m6 "--memory=6g --memory-swap=6g" dtb-p0-trial-dipy python /t/measure.py python /t/dipy/run_dipy.py /in/t1.nii.gz /out/m_dipy_full4m6.nii.gz /w/synthseg_model_weights.pth 4
