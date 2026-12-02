// ---------------------------------------------------------------------
// The frosted-glass look, shared by the stats panel (page.tsx) and the
// buttons over the model (ModelScene.tsx). Everything here is a list of
// Tailwind classes; change them here and both places follow.
//
// Reading the classes:
//   bg-white/45         see-through white -- the number is how solid it
//                       is, out of 100
//   backdrop-blur-xl    how much the glass blurs what is behind it
//                       (sm < md < lg < xl < 2xl)
//   border-white/70     the thin bright edge
//   inset-shadow-[...]  the bright line along the top edge, inside
//   shadow-[...]        the soft shadow underneath
//   bg-linear-to-b from-white/NN to-white/NN
//                       the gloss: a white sheen, stronger at the top
// ---------------------------------------------------------------------

export type GlassTint = "green" | "yellow" | "red";

// A card: the summary box and each metric row.
export const GLASS_CARD =
  "border border-white/70 bg-white/45 backdrop-blur-xl inset-shadow-[0_1px_0_rgba(255,255,255,0.9)] shadow-[0_1px_2px_rgba(15,23,42,0.03),0_10px_28px_-18px_rgba(15,23,42,0.14)]";

// A small status pill ("Optimal", "Normal", ...). Its color comes from
// STATUS_PILL below.
export const GLASS_PILL =
  "inline-flex w-fit items-center gap-1.5 rounded-full border backdrop-blur-md bg-linear-to-b from-white/45 to-white/0 inset-shadow-[0_1px_0_rgba(255,255,255,0.7)]";

// The tint of a status pill: its fill and edge (kept light -- the number
// after the slash is the strength, out of 100), its text color, and the
// color of the small dot.
export const STATUS_PILL: Record<GlassTint, { pill: string; dot: string }> = {
  green: {
    pill: " border-[#24bd89]/25 text-[#0e8160]",
    dot: "bg-[#24bd89]",
  },
  yellow: {
    pill: " border-amber-500/25 text-amber-700",
    dot: "bg-amber-500",
  },
  red: {
    pill: " border-red-400/25 text-red-600",
    dot: "bg-red-500",
  },
};

// A plain (untinted) glass control: the Female / Male toggle and the
// "Hide organs" switch.
export const GLASS_CONTROL =
  "border border-white/70 bg-white/40 backdrop-blur-2xl bg-linear-to-b from-white/40 to-white/0 inset-shadow-[0_1px_0_rgba(255,255,255,0.9)] shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-12px_rgba(15,23,42,0.16)]";

// The chosen half of the Female / Male toggle: a brighter piece of glass
// sitting on the control.
export const GLASS_CONTROL_SELECTED =
  "border border-white bg-white/75 text-black inset-shadow-[0_1px_0_rgba(255,255,255,1)] shadow-[0_1px_3px_rgba(15,23,42,0.08)]";

// ---------------------------------------------------------------------
// The body-part buttons in the menu over the model: no fill, just a thin
// border in the body part's grade color, fully rounded. The chosen
// button gets a stronger border and a barely-there fill.
// ---------------------------------------------------------------------

// The button itself (its colors come from ORGAN_BUTTON_TINT).
//   border  -- a 1px border (border-2 would be 2px)
export const ORGAN_BUTTON =
  "border outline-offset-2 focus-visible:outline-2 focus-visible:outline-black/30";

// Colors, by the body part's grade color: the border, the text, and for
// the chosen button its fill. The number after each slash is the
// strength out of 100 (a fill of 3 is barely there).
//   idle   -- every button that is not the chosen one (hover: is how it
//             looks with the mouse over it).
//   active -- the chosen one.
export const ORGAN_BUTTON_TINT: Record<
  GlassTint,
  { idle: string; active: string }
> = {
  green: {
    idle: "border-[#24bd89]/25 text-black/55 hover:border-[#24bd89]/75 hover:text-black",
    active: "border-[#24bd89]/85 bg-[#24bd89]/3 backdrop-blur-md text-black",
  },
  yellow: {
    idle: "border-amber-400/30 text-black/55 hover:border-amber-400/80 hover:text-black",
    active: "border-amber-400/90 bg-amber-400/3 backdrop-blur-md text-black",
  },
  red: {
    idle: "border-red-400/30 text-black/55 hover:border-red-400/75 hover:text-black",
    active: "border-red-400/85 bg-red-400/3 backdrop-blur-md text-black",
  },
};
