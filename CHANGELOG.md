# Changelog

## 0.5.0 — 2026-12-19
<!-- release: 2c0234a6dcb14e6f5e548809eb7bf5659d6d7307 -->
<!-- isc: ISC-P13, ISC-P14, ISC-P15 -->

Move unlocked connected footprints and their driving dimensions together in the native mouse preview; preserve cancellation and native Undo/Redo.

## 0.4.0 — 2026-12-18
<!-- release: ee3bc032907fe4ab764712337e9af6815bbffd9f -->
<!-- isc: ISC-P9, ISC-P10, ISC-P11, ISC-P12 -->

Keep driving dimensions attached when linked footprints are placed, propagate connected distances, preserve 3D models, and retain native Undo/Redo. Store runtime outside cloud-managed Documents.

## 0.3.2 — 2026-12-18
<!-- release: 2aae9685b63ae437e84e8a7401879a46bdadf383 -->
<!-- isc: ISC-P7, ISC-P8 -->

Fix toolbar point picking and retained handlers across plugin refreshes; verified two mouse picks, native Value edit and Undo after three refreshes.

## 0.3.1 — 2026-12-18
<!-- release: d31fcfd2a4ba7050da346c2c441cc1ab3ab016a6 -->
<!-- isc: ISC-P2, ISC-P7 -->

Verified two mouse clicks open native Dimension Properties; editing 30 to 35 mm moves geometry and one Undo restores it. Escape cancels incomplete picks.

## 0.3.0 — 2026-12-18
<!-- release: 9718172d441fbdb4c1cf7a42425c4128a17af910 -->

Fix mouse picking in standard KiCad: clear the automatic first point, accept two canvas mouse clicks, and refresh handlers cleanly (ISC-P2, ISC-P7).

