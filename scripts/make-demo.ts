import { resolve } from "node:path";
const out = resolve(import.meta.dir, "../demo/Dimension Link Demo.kicad_pcb");
const holes = [
  [80, 80],
  [120, 80],
  [80, 110],
  [120, 110],
];
const board = `(kicad_pcb (version 20260101) (generator "pcbnew") (general (thickness 1.6)) (paper "A4")
 (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (9 "F.SilkS" user "f.silkscreen") (25 "Edge.Cuts" user))
 (setup (pad_to_mask_clearance 0))
 ${holes
   .map(
     (
       [x, y],
       i,
     ) => `(footprint "DimensionLink:MountingHole" (layer "F.Cu") (uuid "${crypto.randomUUID()}") (at ${x} ${y})
 (property "Reference" "H${i + 1}" (at 0 -4 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))
 (property "Value" "M3" (at 0 4 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))
 (fp_circle (center 0 0) (end 3 0) (stroke (width 0.2) (type default)) (fill none) (layer "F.SilkS") (uuid "${crypto.randomUUID()}"))
 (pad "" np_thru_hole circle (at 0 0) (size 3.2 3.2) (drill 3.2) (layers "*.Cu" "*.Mask") (uuid "${crypto.randomUUID()}")))`,
   )
   .join("\n")}
 (gr_rect (start 70 70) (end 140 125) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts") (uuid "${crypto.randomUUID()}")))`;
await Bun.write(out, board);
console.log(out);
