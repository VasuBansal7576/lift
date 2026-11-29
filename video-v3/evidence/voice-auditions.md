# Local narrator auditions

Your checkout looks fine, until you try it without a mouse. Give Lift a page, review the proposed repairs, and keep the changes that help. This experiment uses simulated traffic. The next test is with real people.

All six use Kokoro-82M ONNX at speed 0.92, the same passage and two CPU threads. UTMOS22 strong predicts naturalness. Whisper small.en measures intelligibility. Select the highest MOS among WER ≤5%; WER breaks an exact tie.

| Voice | Predicted MOS | Raw WER | Duration |
| --- | ---: | ---: | ---: |
| af_heart | 4.5357 | 2.70% | 14.123s |
| af_bella | 4.4204 | 2.70% | 14.613s |
| am_michael | 4.4357 | 0.00% | 15.339s |
| am_fenrir | 4.4840 | 0.00% | 14.037s |
| bf_emma | 4.4315 | 0.00% | 12.651s |
| bm_george | 4.3718 | 2.70% | 14.805s |

Selected: **af_heart**. Three 2.70% results reflect Whisper spelling Lift as Lyft; raw WER is retained. These are model estimates from one matched passage, not human MOS or a listening approval.

Code: https://github.com/tarepan/SpeechMOS/tree/v1.2.0. Predictor weights: utmos22_strong_step7459_v1.pt. Both runs and auditions are on-device; public model downloads require no account.
