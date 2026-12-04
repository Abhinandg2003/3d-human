"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
  type RefObject,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useGLTF, useAnimations } from "@react-three/drei";
import { HorizontalBlurShader, VerticalBlurShader } from "three-stdlib";
import {
  Bone,
  BufferAttribute,
  Color,
  DepthTexture,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LoopOnce,
  Matrix3,
  Matrix4,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  NeutralToneMapping,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SkinnedMesh,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from "three";
import {
  dotBakeKey,
  type BakeSurface,
  type DotPlacementParams,
  type OcclusionParams,
} from "./dotBake";
import { runDotBake, warmUpDotWorker } from "./dotBakeRunner";
import { hasDotBake, loadDotBake, saveDotBake } from "./dotBakeCache";
import {
  loadDotBakeFile,
  preloadDotBakeFile,
  saveDotBakeFile,
} from "./dotBakeFile";
import { interpolateToDots, type DotCloudArrays } from "./dotClouds";
import {
  GLASS_CONTROL,
  GLASS_CONTROL_SELECTED,
  ORGAN_BUTTON,
  ORGAN_BUTTON_TINT,
} from "./glass";

export type ViewKey =
  | "reset"
  | "head2"
  | "mental"
  | "eyes"
  | "oral"
  | "thyroid"
  | "heart"
  | "blood"
  | "lungs"
  | "liver"
  | "pancreas"
  | "kidney"
  | "genitals"
  | "bones"
  | "feet"
  | "ent"
  | "skin"
  | "pns"
  | "ans"
  | "digestive"
  | "immunity";
// | "arms"
// | "thighs"
// | "calves";
type Vector3Tuple = [number, number, number];

// The two rigged/posable models the toggle switches between (see MODELS
// below for each one's pose and material names).
const FEMALE_MODEL_PATH = "/female-rigged-nomeshsculpt_pancreas.glb";
const MALE_MODEL_PATH = "/Man_Mesh_clean10.glb";

const VIEWS: Record<
  ViewKey,
  { label: string; camPos: Vector3Tuple; target: Vector3Tuple }
> = {
  // The order here is the order of the sidebar buttons. Brain / Mental
  // Health and Bone & Muscle / Feet share a picture, so they are kept apart.
  reset: {
    label: "Full Body",
    camPos: [-0.25, 1.45, 1.35],
    target: [-0.1, 1.38, 0],
  },
  head2: { label: "Brain", camPos: [-0.75, 1.75, 0.85], target: [0, 1.4, 0] },
  eyes: { label: "Eyes", camPos: [0, 1.52, 0.6], target: [0, 1.5, 0] },
  // Ear, nose and throat: seen from her left side like GI & Oral (the
  // picture is drawn the same way round), from a little further back.
  ent: { label: "ENT", camPos: [0.9, 1.47, 0.04], target: [0, 1.45, 0.03] },
  // Seen from her left side, so her face points to the left of the screen
  // -- the same way the GI & oral picture is drawn.
  oral: {
    label: "GI & Oral",
    camPos: [0.75, 1.46, 0.05],
    target: [0, 1.44, 0.02],
  },
  thyroid: { label: "Thyroid", camPos: [0.25, 1.15, 0.7], target: [0, 1.4, 0] },
  bones: {
    label: "Bone & Muscle",
    camPos: [-0, 0.65, 1.25],
    target: [0, 0.75, 0],
  },
  heart: { label: "Heart", camPos: [0.45, 1.45, 1.25], target: [0, 1.38, 0] },
  blood: { label: "Blood", camPos: [0, 1.35, 1.0], target: [0, 1.28, 0] },
  lungs: { label: "Lungs", camPos: [-0, 1.35, 0.9], target: [0, 1.28, 0] },
  liver: { label: "Liver", camPos: [-0.45, 1.25, 0.6], target: [0, 1.18, 0] },
  pancreas: { label: "Pancreas", camPos: [0, 1.22, 0.8], target: [0, 1.14, 0] },
  kidney: { label: "Kidney", camPos: [0, 1.25, 0.85], target: [0, 1.1, 0] },
  // The whole digestive tract, straight from the front.
  digestive: {
    label: "Digestive Tract",
    camPos: [0, 1.15, 1.1],
    target: [0, 1.08, 0],
  },
  genitals: {
    label: "Reproductive",
    camPos: [-0, 1.05, 1.0],
    target: [0, 0.9, 0],
  },
  // Neck to hips, straight from the front.
  immunity: {
    label: "Immunity",
    camPos: [0, 1.2, 1.5],
    target: [0, 1.14, 0],
  },
  // The whole body, straight from the front. (The two nervous systems
  // share a picture, so they are kept apart in the menu, like Brain and
  // Mental Health.)
  pns: {
    label: "Peripheral Nerves",
    camPos: [0, 0.76, 2.9],
    target: [0, 0.76, 0],
  },
  // The whole body from the front, with skin-colored dots (no picture).
  skin: { label: "Skin", camPos: [0, 0.78, 2.75], target: [0, 0.78, 0] },
  // Same region, image and pose as Brain, with its own button and data.
  // The camera sits a little further round to the front and lower than
  // Brain's, so choosing it visibly moves the view.
  mental: {
    label: "Mental Health",
    camPos: [-0.8, 1.7, 0.9],
    target: [0, 1.4, 0],
  },
  // Same picture as Peripheral Nerves, from further away.
  ans: {
    label: "Autonomic Nerves",
    camPos: [0, 0.76, 3.5],
    target: [0, 0.76, 0],
  },
  // The calves, seen from the front.
  feet: { label: "Feet", camPos: [-0, 0.5, -1.25], target: [0, 0.35, 0] },
  // arms: { label: "Arms", camPos: [0.7, 1.35, 1.3], target: [0.5, 1.25, 0] },
  // thighs: { label: "Thighs", camPos: [-0, 0.65, 1.25], target: [0, 0.75, 0] },
  // calves: { label: "Calves", camPos: [-0, 0.45, -1.25], target: [0, 0.38, 0] },
};

// Maps each camera-view button to the name of the animation Action/clip it
// should trigger on the rigged model. "reset" points at your own
// "default" pose clip -- change the string below if you named it
// differently in Blender. Each model has its own map (its clips are named
// differently): this one is the female model's, MALE_POSE_ACTION_NAMES
// below the man's.
const FEMALE_POSE_ACTION_NAMES: Record<ViewKey, string | null> = {
  reset: "default",
  head2: "default",
  mental: "default",
  eyes: "default",
  oral: "default",
  thyroid: "head2",
  heart: "default",
  blood: "default",
  lungs: "default",
  liver: "default",
  pancreas: "default",
  kidney: "default",
  genitals: "default",
  bones: "default",
  feet: "default",
  ent: "default",
  skin: "default",
  pns: "default",
  ans: "default",
  digestive: "default",
  immunity: "default",
  // arms: "arm",
};

// The man's pose clips (Man_Mesh_clean9.glb has: default, head, heart, arm).
const MALE_POSE_ACTION_NAMES: Record<ViewKey, string | null> = {
  reset: "default",
  head2: "head",
  mental: "head",
  eyes: "default",
  oral: "default",
  thyroid: "head",
  heart: "default",
  blood: "default",
  lungs: "default",
  liver: "default",
  pancreas: "default",
  kidney: "default",
  genitals: "default",
  bones: "default",
  feet: "default",
  ent: "head",
  skin: "default",
  pns: "default",
  ans: "default",
  digestive: "default",
  immunity: "default",
  // arms: "arm",
};

// Only while "Hide organs" is ON: regions that borrow ANOTHER region's
// dots for the color highlight. Written as  region: region-to-color.
// Blood has no slot of its own in either GLB, so with the images hidden
// it colors the heart's dots instead of nothing. With "Hide organs" off
// this is ignored (blood shows its own image, as usual). Remove a line
// once that region has its own slot painted.
const HIDE_ORGANS_DOT_REGION: Record<string, string> = {
  femaleblood: "femaleheart",
  blood: "heart3",
};

// Maps each view/button to the name of the MATERIAL SLOT (assigned to a
// group of faces in Blender) that is "the organ" when that pose is
// active. The dots around it fade out, and its image is shown over the
// model, centered on it. This is a separate mapping from the pose names
// above on purpose -- the pose clip for the arms button is named "arm"
// (singular), but the material slot covering that same area is named
// differently. "reset" has no region at all -- clicking it turns every
// effect off. Female model's slots here, the man's below.
const FEMALE_HIGHLIGHT_REGION_NAMES: Record<ViewKey, string | null> = {
  reset: null,
  head2: "femalebrainfinal",
  mental: "femalebrainfinal",
  // TODO(material slots): "femaleeyes", "femaleoral", "femaleblood" and
  // "femalepancreas" don't exist in the GLB yet. Until they do, their
  // images sit at the fixed `position` given in FEMALE_ORGAN_IMAGES and no
  // dots fade. Rename these to the real slot names once they are painted.
  eyes: "femaleeyes",
  oral: "femaleoral",
  thyroid: "femalethyroid",
  heart: "femaleheart",
  blood: "femaleblood",
  lungs: "femalelungs",
  liver: "femaleliver",
  pancreas: "femalepancreas",
  kidney: "femalekidney",
  genitals: "femalegenitals",
  bones: "femalethighs",
  feet: "femalecalves",
  // These have no material slot on the model: each is an AREA of the
  // body instead (see FEMALE_DOT_AREAS), with its picture at a fixed spot.
  ent: "ent",
  skin: "area-skin",
  pns: "area-nerves",
  ans: "area-nerves",
  digestive: "area-digestive",
  immunity: "area-immunity",
  // arms: "femalearms",
  // calves: "femalecalves",
};

// The man's material slots (from Man_Mesh_clean9.glb's material list).
const MALE_HIGHLIGHT_REGION_NAMES: Record<ViewKey, string | null> = {
  reset: null,
  head2: "head3",
  mental: "head3",
  // TODO(material slots): "eyes", "oral", "blood" and "pancreas" don't
  // exist in the GLB yet -- see the note in the female map above.
  eyes: "eyes",
  oral: "oral",
  thyroid: "thyroid2",
  heart: "heart3",
  blood: "blood",
  lungs: "lungs3",
  liver: "liver3",
  pancreas: "pancreas",
  kidney: "kidney4",
  genitals: "genitals",
  bones: "thighs",
  feet: "calves",
  // Areas, not material slots -- see MALE_DOT_AREAS.
  ent: "ent",
  skin: "area-skin",
  pns: "area-nerves",
  ans: "area-nerves",
  digestive: "area-digestive",
  immunity: "area-immunity",
  // arms: "hands5",
  // calves: "calves",
};

// ---------------------------------------------------------------------
// Dotted look. The body itself is invisible -- only dots pinned to its
// skin are drawn, each one a flat round dot facing the screen, with the
// page background showing between them. See DOT_VERTEX_SHADER for how it
// works.
// ---------------------------------------------------------------------

// Resting dot color.
const DOT_COLOR = "#dcdcdc";
// Dot color inside the selected region when its organ image is NOT shown:
// "Hide organs" is on, or that region has no image. The dots fade from
// DOT_COLOR to this instead of fading out.
const HIGHLIGHT_COLOR = "#8df0b0";
// The dot color of the Skin view (it has no picture: the whole body's
// dots turn this color instead).
const SKIN_DOT_COLOR = "#ffdfc9";
// Views whose dots turn a color of their own instead of HIGHLIGHT_COLOR.
const VIEW_HIGHLIGHT_COLORS: Partial<Record<ViewKey, string>> = {
  skin: SKIN_DOT_COLOR,
};

// ---------------------------------------------------------------------
// Dot areas. A body part with no material slot painted on the model
// (ENT, skin, the nervous systems, the digestive tract, immunity) still
// needs to say WHICH dots change when it is chosen -- fade out under its
// picture, or turn skin-colored. It does that with an area: a box around
// part of the body. One table per model.
//
// All in meters, measured on the model standing in its rest pose (the
// arms held out to the sides, away from the body -- so a box around the
// torso does not catch the arms):
//   x: [from, to] - left / right. + = her left side (right of the screen
//                   from the front). Left out = the full width.
//   y: [from, to] - height above the floor. Left out = head to toe.
//   z: [from, to] - back / front. + = forward. Left out = the full depth.
//   soft          - how wide the soft edge of the box is. 0.04 = the
//                   effect fades away over 4cm.
//   strength      - how strongly the dots inside change. 1 = the normal
//                   change (default), 0.5 = half way. Under a picture it
//                   can go past 1: the normal fade still leaves the dots
//                   faintly visible, and from there up to 2 they fade
//                   the rest of the way -- 2 = the dots are gone.
// An entry with nothing but a strength is the whole body.
// ---------------------------------------------------------------------
interface DotArea {
  x?: [number, number];
  y?: [number, number];
  z?: [number, number];
  soft?: number;
  strength?: number;
}
const FEMALE_DOT_AREAS: Record<string, DotArea> = {
  // Skin: every dot on the body.
  "area-skin": {},
  // The nervous systems run through the whole body: every dot is hidden
  // completely, so only the nerves show.
  "area-nerves": { strength: 1 },
  // Ear, nose and throat: the head below the forehead, and the neck.
  "ent": { y: [1.36, 1.54], soft: 0.05 },
  // Digestive tract: the belly, from under the chest to the hips.
  "area-digestive": { x: [-0.17, 0.17], y: [0.9, 1.2], soft: 0.05 },
  // Immunity: the trunk, neck to hips.
  "area-immunity": { x: [-0.1, 0.1], y: [0.9, 1.35], soft: 0.05 },
};
const MALE_DOT_AREAS: Record<string, DotArea> = {
  "area-skin": {},
  "area-nerves": { strength: 1 },
  "ent": {x: [-0.07, 0.05], y: [1.4, 1.56], soft: 0.05 },
  "area-digestive": { x: [-0.1, 0.1], y: [0.86, 1.2], soft: 0.05 },
  "area-immunity": { x: [-0.1, 0.1], y: [0.88, 1.3], soft: 0.05 },
};

/** 0..1: how far inside the area a point (in meters) is. */
function dotAreaWeight(area: DotArea, x: number, y: number, z: number) {
  const soft = Math.max(area.soft ?? 0, 1e-6);
  let weight = area.strength ?? 1;
  const point = [x, y, z];
  const ranges = [area.x, area.y, area.z];
  for (let axis = 0; axis < 3; axis++) {
    const range = ranges[axis];
    if (!range) continue;
    // 1 inside the range, easing to 0 over `soft` outside either end.
    const outside = Math.max(range[0] - point[axis], point[axis] - range[1], 0);
    const t = Math.min(1, outside / soft);
    weight *= 1 - t * t * (3 - 2 * t);
  }
  return weight;
}

// Distance between neighboring dots (rows and columns), in the GLB's own
// unscaled units -- the female model is ~4.43 units tall, so 0.01 is
// ~3.6mm on the rendered body. Smaller = finer.
const DOT_SPACING = 0.01;
// Dot radius as a fraction of DOT_SPACING (0.5 = neighbors touch), for
// fully lit skin (MIN) and for skin in shadow / inside crevices (MAX).
// Halftone: the darker a spot is lit, the bigger its dot. Dots always
// face the screen, so this is their on-screen size wherever they sit.
const DOT_MIN_RADIUS = 0.15;
const DOT_MAX_RADIUS = 0.4;
// Dot opacity for fully lit (MIN) and fully shadowed (MAX) skin.
const DOT_MIN_OPACITY = 0.7;
const DOT_MAX_OPACITY = 1;
// Which lit brightness counts as "in shadow" (at or below DOT_LIGHT_DARK:
// MAX radius/opacity) and "fully lit" (at or above DOT_LIGHT_BRIGHT: MIN
// radius/opacity), smoothly in between.
const DOT_LIGHT_DARK = 0.25;
const DOT_LIGHT_BRIGHT = 1.15;
// Inside the selected region the dots are scaled by DOT_HIGHLIGHT_GROW
// (1 = same size), and:
// - organ image shown: they keep DOT_HIGHLIGHT_OPACITY of their normal
//   opacity (1 = no change, 0 = fully invisible), so the image reads;
// - organ image hidden / none: they turn HIGHLIGHT_COLOR and are at least
//   DOT_COLOR_HIGHLIGHT_OPACITY opaque.
const DOT_HIGHLIGHT_GROW = 1;
const DOT_HIGHLIGHT_OPACITY = 0.12;
const DOT_COLOR_HIGHLIGHT_OPACITY = 0.75;
// How far behind the body's visible surface (as a fraction of
// DOT_SPACING) a dot may sit and still show.
const DOT_OCCLUSION_TOLERANCE = 1.5;
// Fade-in speed once the dots have been placed on load.
const DOT_REVEAL_SPEED = 3;

// How far (in the model's own unscaled local units) the dot fade bleeds
// past the region's original Blender material-slot boundary before
// fading to nothing. Every vertex on the WHOLE mesh gets a 0..1 weight
// based on its distance to the nearest vertex of the active region,
// eased with a smoothstep. Bigger = softer/wider halo.
const HIGHLIGHT_BLEND_RADIUS = 0.35;

// Per-region overrides for the radius above -- keyed by the material slot
// name (e.g. "femaleheart", "kidney4"), NOT the view key.
const FEMALE_HIGHLIGHT_BLEND_RADIUS_OVERRIDES: Record<string, number> = {
  femalethyroid: 0.1,
  femaleheart: 0.2,
  femalekidney: 0.2,
  femaleliver: 0.15,
  femalebrainfinal: 0.25,
  femalelungs: 0.15,
  femalethighs: 0.15,
  femalegenitals: 0.15,
  femalecalves: 0.15,
  femaleeyes: 0.07,
    femaleoral: 0.07,
      femalepancreas: 0.07,
};

const MALE_HIGHLIGHT_BLEND_RADIUS_OVERRIDES: Record<string, number> = {
  thyroid2: 0.15,
  kidney4: 0.25,
  liver3: 0.2,
  head3: 0.25,
  thighs: 0.25,
  genitals: 0.25,
  calves: 0.2,
  eyes: 0.07,
  oral: 0.07,
  pancreas: 0.1,
  ent: 0.05
};

// ---------------------------------------------------------------------
// Organ images. NOT mapped onto the skin: each image is a flat picture
// that always faces the camera, floating over the model. It is pinned to
// the CENTER of the selected region's faces (tracked through the pose,
// so it follows the body when it moves), and sized in meters on the
// rendered body -- a brain image can be 0.3m wide while a thyroid image
// is 0.1m.
//
// How an image is placed, all tunable per organ:
//   width    - how wide the image is, in meters (height follows the
//              image's own aspect ratio, or use `height` to override).
//   anchor   - which point OF THE IMAGE sits on the region's center, as
//              [x, y] from 0..1 (0,0 = bottom-left, 1,1 = top-right).
//              Default [0.5, 0.5] = the middle of the image. E.g. for a
//              heart picture whose heart is in the lower-left of the
//              file, use [0.3, 0.35] so THAT spot lands on the region.
//   scale    - size multiplier for this organ only: 1 = `width` as
//              written, 1.2 = 20% bigger, 0.8 = 20% smaller. The quick
//              way to resize one organ without redoing its width.
//   modelOffset - moves the image from the region's center, in meters
//              ON THE MODEL (her own axes, whatever the camera does):
//              [x, y] or [x, y, z].
//                x: + = toward the right of the screen when she is seen
//                       from the front (her own left side), - = the other;
//                y: + = up toward the head, - = down toward the feet;
//                z: + = forward (out of her chest), - = toward her back.
//              Use this when a region's center isn't where the organ
//              should sit (brain, liver). 0.05 = 5cm on the body.
//   offset   - nudges the image from there, in meters ON SCREEN:
//              [right, up]. Negative = left / down. Follows the camera,
//              not the body.
//   rotation - degrees, counter-clockwise on screen.
//   opacity  - 0..1 final opacity of the picture.
//   center   - "mean" = average of the region's points (default);
//              "bounds" = middle of the region's bounding box. Try
//              "bounds" for long/L-shaped regions like arms.
//   responsive - different values per screen size. Anything listed under
//              `mobile` / `tablet` / `desktop` replaces the organ's main
//              value on that screen size (see ORGAN_IMAGE_TABLET_FROM /
//              ORGAN_IMAGE_DESKTOP_FROM for where they switch); anything
//              not listed keeps the main value. E.g.
//                { src, width: 0.3, modelOffset: [0, 0.05],
//                  responsive: { mobile: { width: 0.24, modelOffset: [0, 0.03] } } }
// ---------------------------------------------------------------------
// The values that can differ per screen size.
interface OrganImagePlacement {
  width: number;
  height?: number;
  scale?: number;
  modelOffset?: [number, number] | [number, number, number];
  offset?: [number, number];
  opacity?: number;
}
type ScreenSize = "mobile" | "tablet" | "desktop";
interface OrganImage extends OrganImagePlacement {
  src: string;
  anchor?: [number, number];
  rotation?: number;
  center?: "mean" | "bounds";
  // true = a second copy of the picture is drawn on the other side of
  // her body, flipped left-right: same height, opposite x (modelOffset,
  // position and offset all mirrored). For paired parts -- one thigh's
  // setting gives both thighs.
  mirror?: boolean;
  // Where the image sits when the model has NO material slot with this
  // organ's name (yet): a fixed spot in meters, [x, y, z] -- x: + = her
  // left side (right of the screen from the front), y: height above the
  // floor, z: + = in front of her. Ignored as soon as the slot exists;
  // the image is then pinned to the slot's center and follows the pose.
  // modelOffset / offset are still added on top either way.
  position?: [number, number, number];
  // "position" = always sit at `position`, even when the model HAS a slot
  // with this name (the slot then only fades the dots). Default "slot" =
  // pinned to the slot's center whenever the slot exists.
  pinTo?: "slot" | "position";
  // Overrides ORGAN_IMAGE_BLACK_AND_WHITE for this organ only.
  blackAndWhite?: boolean;
  // Overrides ORGAN_IMAGE_COLOR for this organ only (null = its own colors).
  color?: string | null;
  responsive?: Partial<Record<ScreenSize, Partial<OrganImagePlacement>>>;
}

/** The same placement on the other side of the body (x flipped). */
function mirrorPlacement<T extends Partial<OrganImagePlacement>>(
  placement: T,
): T {
  const { modelOffset, offset } = placement;
  return {
    ...placement,
    ...(modelOffset && {
      modelOffset: [-modelOffset[0], modelOffset[1], modelOffset[2] ?? 0],
    }),
    ...(offset && { offset: [-offset[0], offset[1]] }),
  };
}

/** An organ image's settings for its mirrored copy (see `mirror`). */
function mirrorOrganImage(cfg: OrganImage): OrganImage {
  const mirrored: OrganImage = mirrorPlacement(cfg);
  if (cfg.position)
    mirrored.position = [-cfg.position[0], cfg.position[1], cfg.position[2]];
  if (cfg.anchor) mirrored.anchor = [1 - cfg.anchor[0], cfg.anchor[1]];
  if (cfg.rotation) mirrored.rotation = -cfg.rotation;
  if (cfg.responsive) {
    mirrored.responsive = {};
    for (const size of Object.keys(cfg.responsive) as ScreenSize[]) {
      mirrored.responsive[size] = mirrorPlacement(cfg.responsive[size] ?? {});
    }
  }
  return mirrored;
}

// Keyed by material slot name, same as the highlight maps. The sizes and
// offsets below are starting guesses -- tune them per organ.
// A file that doesn't exist is silently skipped (that region stays blank).
const FEMALE_ORGAN_IMAGES: Record<string, OrganImage> = {
  femalebrainfinal: {
    src: "/images/organs/brain.webp",
    width: 0.26,
    opacity: 0.25,
    scale: 0.85,
    modelOffset: [0.025, -0.05],
  },
  femaleeyes: {
    src: "/images/organs/eyes.webp",
    width: 0.12,
    opacity: 0.4,
    scale: 1,
    position: [0, 1.505, 0.1],
  },
  femaleoral: {
    src: "/images/organs/gi_oral.webp",
    width: 0.22,
    opacity: 0.3,
    scale: 0.9,
    position: [0, 1.42, 0.009],
    pinTo: "position",
  },
  femalethyroid: {
    src: "/images/organs/thyroid.webp",
    width: 0.12,
    opacity: 0.25,
    scale: 0.7,
  },
  femaleheart: {
    src: "/images/organs/heart_vascular.webp",
    width: 0.2,
    opacity: 0.25,
    scale: 0.9,
    modelOffset: [-0.035, -0.02],
    position: [-0.0, 1.22, 0.1],
  },
  femaleblood: {
    src: "/images/organs/blood.webp",
    width: 0.2,
    opacity: 0.25,
    scale: 0.85,
    position: [0, 1.22, 0.1],
  },
  femalelungs: {
    src: "/images/organs/lungs.webp",
    width: 0.38,
    opacity: 0.25,
    scale: 0.8,
    modelOffset: [0.0, 0.05],
  },
  femaleliver: {
    src: "/images/organs/liver_biliary.webp",
    width: 0.26,
    opacity: 0.25,
    scale: 0.8,
    modelOffset: [0.05, -0.05],
  },
  femalepancreas: {
    src: "/images/organs/pancreas.webp",
    width: 0.2,
    opacity: 0.25,
    scale: 0.9,
    position: [0.02, 1.13, 0.1],
    modelOffset: [0.0, -0.05],
  },
  femalekidney: {
    src: "/images/organs/kidney_urinary.webp",
    width: 0.24,
    opacity: 0.3,
    scale: 1.9,
    modelOffset: [-0.01, -0.04],
  },
  femalegenitals: {
    src: "/images/organs/reproductive_female.webp",
    width: 0.2,
    opacity: 0.4,
    scale: 1,
    modelOffset: [-0.005, 0.02],
    position: [0, 0.92, 0.1],
  },
  // Bone & muscle: the thighs' region is BOTH thighs, so its center is
  // between the legs -- modelOffset x moves the picture onto one thigh.
  femalethighs: {
    src: "/images/organs/bone_muscle.webp",
    mirror: true,
    width: 0.16,
    opacity: 0.25,
    scale: 1.1,
    modelOffset: [0.09, 0],
    position: [0.09, 0.75, 0.08],
  },
  // Feet: the same picture on both calves (the region is BOTH calves).
  femalecalves: {
    src: "/images/organs/bone_muscle.webp",
    mirror: true,
    width: 0.12,
    opacity: 0.25,
    scale: 1.3,
    modelOffset: [0.085, 0],
    position: [0.075, 0.33, 0.05],
  },
  // --- Pictures with no material slot on the model: each sits at its
  // fixed `position` (x, height above the floor, z), and the dots under
  // it are faded by its area in FEMALE_DOT_AREAS. ---
  // Ear, nose and throat: a side view of the head, seen from her left.
  "ent": {
    src: "/images/organs/ENT.webp",
    width: 0.257,
    height: 0.293,
    opacity: 0.4,
    scale: 0.91,
    position: [-0.09, 1.449, 0.026],
  },
  // Peripheral and autonomic nervous systems: the whole body, head to toe.
  "area-nerves": {
    src: "/images/organs/p_nervous_system_female.webp",
    width: 1.11,
    height: 2.41,
    opacity: 0.6,
    scale: 1,
    position: [0, 0.81, 0.05],
  },
  // Digestive tract: from the lower chest down to the hips.
  "area-digestive": {
    src: "/images/organs/digestive.webp",
    width: 0.42,
    opacity: 0.35,
    scale: 0.8,
    position: [0, 1.035, 0.08],
  },
  // Immunity: neck to hips.
  "area-immunity": {
    src: "/images/organs/immunity.webp",
    width: 0.59,
    opacity: 0.4,
    scale: 0.65,
    position: [0, 1.13, 0.08],
  },
};
// Same images and settings as the female model, keyed by the man's own
// material slot names. Tune them separately from hers here.
const MALE_ORGAN_IMAGES: Record<string, OrganImage> = {
  head3: {
    src: "/images/organs/brain.webp",
    width: 0.26,
    opacity: 0.25,
    scale: 0.97,
    modelOffset: [0.015, -0.058],
  },
  eyes: {
    src: "/images/organs/eyes.webp",
    width: 0.12,
    opacity: 0.25,
    scale: 1.2,
    position: [0, 1.538, 0.1],
  },
  oral: {
    src: "/images/organs/gi_oral.webp",
    width: 0.22,
    opacity: 0.25,
    scale: 1,
    position: [0, 1.44, 0.04],
    pinTo: "position",
  },
  thyroid2: {
    src: "/images/organs/thyroid.webp",
    width: 0.12,
    opacity: 0.25,
    scale: 0.7,
  },
  heart3: {
    src: "/images/organs/heart_vascular.webp",
    width: 0.2,
    opacity: 0.25,
    scale: 0.9,
    modelOffset: [-0.008, 0],
  },
  blood: {
    src: "/images/organs/blood.webp",
    width: 0.2,
    opacity: 0.25,
    scale: 1,
    position: [0, 1.22, 0.1],
  },
  lungs3: {
    src: "/images/organs/lungs.webp",
    width: 0.38,
    opacity: 0.25,
    scale: 0.85,
    modelOffset: [-0.004, 0.083],
  },
  liver3: {
    src: "/images/organs/liver_biliary.webp",
    width: 0.26,
    opacity: 0.25,
    scale: 0.85,
    modelOffset: [0.01, -0.03],
  },
  pancreas: {
    src: "/images/organs/pancreas.webp",
    width: 0.2,
    opacity: 0.25,
    scale: 1,
    position: [-0.02, 1.08, 0.1],
  },
  kidney4: {
    src: "/images/organs/kidney_urinary.webp",
    width: 0.24,
    opacity: 0.25,
    scale: 2.1,
    modelOffset: [-0.01, -0.04],
  },
  genitals: {
    src: "/images/organs/reproductive_male.webp",
    width: 0.12,
    opacity: 0.4,
    scale: 1,
    modelOffset: [0, 0.02],
    position: [0, 0.9, 0.1],
  },
  // Bone & muscle on one thigh -- see the note in the female table.
  thighs: {
    src: "/images/organs/bone_muscle.webp",
    mirror: true,
    width: 0.16,
    opacity: 0.25,
    scale: 1.2,
    modelOffset: [0.08, -0.04],
    position: [0.1, 0.78, 0.08],
  },
  // Feet: the same picture on both calves.
  calves: {
    src: "/images/organs/bone_muscle.webp",
    mirror: true,
    width: 0.12,
    opacity: 0.25,
    scale: 1.5,
    modelOffset: [0.11, -0.035],
    position: [0.08, 0.3, 0.05],
  },
  // --- Pictures with no material slot on the model -- see the note in
  // the female table. ---
  "ent": {
    src: "/images/organs/ENT.webp",
    width: 0.279,
    height: 0.293,
    opacity: 0.4,
    scale: 0.95,
    position: [0, 1.48, 0.056],
  },
  "area-nerves": {
    src: "/images/organs/p_nervous_system_male.webp",
    width: 1.22,
    height: 2.49,
    opacity: 0.6,
    scale: 1,
    position: [0, 0.83, 0.05],
  },
  "area-digestive": {
    src: "/images/organs/digestive.webp",
    width: 0.495,
    opacity: 0.35,
    scale: 0.75,
    position: [0, 1.03, 0.1],
  },
  "area-immunity": {
    src: "/images/organs/immunity.webp",
    width: 0.657,
    opacity: 0.4,
    scale: 0.7,
    position: [0, 1.1, 0.1],
  },
};

// --- Image tuning knobs (apply to EVERY organ image, on top of each
// organ's own width / opacity above) ---
// Overall size multiplier. 1 = the per-organ widths as written, 1.2 = 20%
// bigger everywhere.
const ORGAN_IMAGE_SCALE = 0.7;
// Overall opacity multiplier, 0..1. 1 = fully opaque, 0.5 = half
// see-through. Multiplied with an organ's own `opacity`, if it has one.
const ORGAN_IMAGE_OPACITY = 1;
// Extra size multiplier per screen size, by the browser window's width:
// mobile below ORGAN_IMAGE_TABLET_FROM px, tablet up to
// ORGAN_IMAGE_DESKTOP_FROM px, desktop from there (the defaults match
// Tailwind's `sm` and `lg`, which the page layout switches on).
const ORGAN_IMAGE_TABLET_FROM = 640;
const ORGAN_IMAGE_DESKTOP_FROM = 1024;
const ORGAN_IMAGE_RESPONSIVE_SCALE = { mobile: 1, tablet: 1, desktop: 1 };
// An image is never drawn wider or taller than this fraction of the 3D
// canvas: on a narrow screen a big image shrinks to fit instead of being
// cut off at the edges. 1 = may fill the canvas edge to edge; a big
// number (e.g. 99) turns this off.
const ORGAN_IMAGE_MAX_SCREEN_FRACTION = 0.9;
// (An image's `offset` is scaled together with its size, so it keeps
// sitting on the same spot of the body at every size.)

// Black & white mode: true = every organ image is drawn in greyscale
// (its colors removed, light and dark kept), false = in its own colors.
// One organ can go against this with its own `blackAndWhite: true/false`.
const ORGAN_IMAGE_BLACK_AND_WHITE = false;
// Recolor: changes the images' color in code, without touching the files.
// Every pixel's HUE is replaced with this color's hue, while its own
// lightness and richness are kept -- so a picture made of many different
// blues becomes the same picture in many different greens (or reds, ...),
// not a flat fill.
//   COLOR            - any CSS color ("#24bd89", "tomato"), or null to
//                      keep the files' own colors. Only its hue is used:
//                      "#24bd89" and a darker green give the same result.
//   COLOR_SATURATION - how rich the color is. 1 = as rich as the file,
//                      0.5 = more muted, 1.5 = more vivid, 0 = grey.
//   COLOR_BRIGHTNESS - 1 = as bright as the file, below = darker, above
//                      = lighter.
// One organ can have its own with `color: "#..."` (or `color: null` for
// its original colors). Black & white mode, when on, wins over this.
const ORGAN_IMAGE_COLOR: string | null = null;
const ORGAN_IMAGE_COLOR_SATURATION = 1;
const ORGAN_IMAGE_COLOR_BRIGHTNESS = 1;
// Fill mode: how ORGAN_IMAGE_COLOR is applied.
//   false = hue change (above): the picture keeps its light and dark
//           shades, only moved to the new color.
//   true  = flat fill: every visible pixel becomes EXACTLY that color, so
//           the whole picture is one single shade. Only the picture's
//           shape (its transparency) is kept. COLOR_SATURATION and
//           COLOR_BRIGHTNESS do nothing in this mode.
const ORGAN_IMAGE_COLOR_FILL_MODE = false;
// How long (seconds) a newly selected organ's image waits before it
// starts fading in, so the camera and the pose get a head start and the
// previous image is on its way out. 0 = no wait. The old image starts
// fading out right away either way.
const ORGAN_IMAGE_SHOW_DELAY = 0.45;
// TV-glitch entrance: while an organ image fades in, horizontal strips of
// it jump sideways at random, fast, and settle into place. No colors are
// split. It costs nothing extra to draw (same single texture lookup).
//   GLITCH          - true = on, false = plain fade in.
//   GLITCH_DURATION - seconds until it has fully settled.
//   GLITCH_SHIFT    - how far a strip can jump at the start, as a
//                     fraction of the image's width (0.15 = 15%).
//   GLITCH_BANDS    - how many horizontal strips the image is cut into.
//   GLITCH_RATE     - how many times per second the strips re-shuffle.
const ORGAN_IMAGE_GLITCH = true;
const ORGAN_IMAGE_GLITCH_DURATION = 0.55;
const ORGAN_IMAGE_GLITCH_SHIFT = 0.15;
const ORGAN_IMAGE_GLITCH_BANDS = 18;
const ORGAN_IMAGE_GLITCH_RATE = 24;
// Fade speed of the images in/out, in roughly 1/seconds.
const ORGAN_IMAGE_FADE_SPEED = 4;
// How many of a region's points are tracked each frame to find its
// center. More = a more exact center on huge regions, slower.
const ORGAN_CENTER_SAMPLES = 96;

// Man_Mesh clean3.glb's own mesh is ~4.96 units tall, but every camera target/
// distance above was tuned assuming a roughly 1.8-unit-tall human, matching
// the old male_7.glb. Rather than re-tune every camera number, we shrink the
// model itself on import. Cleanest long-term fix is applying scale in Blender
// before export instead (Object > Apply > Scale) -- then this constant can go
// back to 1. (Used as the female model's scale; the man has his own, see
// MODELS.)
const MAN_MESH_SCALE = 1.8 / 4.96;

// Everything that differs between the two models. The toggle picks one.
type ModelKey = "female" | "male";
interface ModelConfig {
  label: string;
  path: string;
  poseActionNames: Record<ViewKey, string | null>;
  highlightRegionNames: Record<ViewKey, string | null>;
  highlightBlendRadiusOverrides: Record<string, number>;
  organImages: Record<string, OrganImage>;
  dotAreas: Record<string, DotArea>;
  // GLB units -> meters on screen (see MAN_MESH_SCALE).
  scale: number;
}
const MODELS: Record<ModelKey, ModelConfig> = {
  female: {
    label: "Female",
    path: FEMALE_MODEL_PATH,
    scale: MAN_MESH_SCALE,
    poseActionNames: FEMALE_POSE_ACTION_NAMES,
    highlightRegionNames: FEMALE_HIGHLIGHT_REGION_NAMES,
    highlightBlendRadiusOverrides: FEMALE_HIGHLIGHT_BLEND_RADIUS_OVERRIDES,
    organImages: FEMALE_ORGAN_IMAGES,
    dotAreas: FEMALE_DOT_AREAS,
  },
  male: {
    label: "Male",
    path: MALE_MODEL_PATH,
    // His mesh is 4.95 units tall -> 1.65m, close to the female's ~1.61m.
    scale: 1.65 / 4.95,
    poseActionNames: MALE_POSE_ACTION_NAMES,
    highlightRegionNames: MALE_HIGHLIGHT_REGION_NAMES,
    highlightBlendRadiusOverrides: MALE_HIGHLIGHT_BLEND_RADIUS_OVERRIDES,
    organImages: MALE_ORGAN_IMAGES,
    dotAreas: MALE_DOT_AREAS,
  },
};
// Which model shows first.
const DEFAULT_MODEL: ModelKey = "female";

// How fast the dot fade eases in when switching views, in roughly
// 1/seconds. Higher = snappier. 4 -> ~95% faded after ~0.75s.
const HIGHLIGHT_FADE_SPEED = 4;

// How fast each pose's blend weight converges toward its target (1 if
// it's the active pose, 0 otherwise), in roughly 1/seconds. Lower =
// slower/dreamier transitions, higher = snappier. A pose is ~95% settled
// after about 3/POSE_BLEND_SPEED seconds.
const POSE_BLEND_SPEED = 2.2;

// Once an eased value (a fade) is this close to where it is heading, it
// is set to exactly that and stops changing -- far below anything a
// screen can show. Without it these values creep toward their target
// forever, and the picture would have to be redrawn forever with them.
const SETTLE_EPSILON = 0.000001;
// Same for the camera, in meters.
const CAMERA_SETTLE_DISTANCE = 0.0000001;

/**
 * Moves holder.value a step toward `target` (k = 0..1 of the way), and
 * finishes exactly on it once close enough. True if the value changed.
 */
function easeToward(
  holder: { value: number },
  target: number,
  k: number,
): boolean {
  const current = holder.value;
  let next = current + (target - current) * k;
  if (Math.abs(target - next) < SETTLE_EPSILON) next = target;
  holder.value = next;
  return next !== current;
}

// Page background behind the canvas.
const PAGE_BACKGROUND = "#f9f9f9";

// ---------------------------------------------------------------------
// Per-button grade ring. Mirrors the same S/A/B/C/D/E/F -> segments/color
// mapping used for the big score ring on the main page, just drawn small
// and placed next to each sidebar button's label.
// ---------------------------------------------------------------------
type StatusColor = "green" | "yellow" | "red";

const BUTTON_RING_RADIUS = 27;
const BUTTON_RING_CIRCUMFERENCE = 2 * Math.PI * BUTTON_RING_RADIUS;
const BUTTON_RING_SEGMENT_COUNT = 6;
const BUTTON_RING_SEGMENT_GAP = 4;
const BUTTON_RING_SEGMENT_LENGTH =
  (BUTTON_RING_CIRCUMFERENCE -
    BUTTON_RING_SEGMENT_COUNT * BUTTON_RING_SEGMENT_GAP) /
  BUTTON_RING_SEGMENT_COUNT;
const BUTTON_RING_TRACK_COLOR = "#e5e7eb";

// Same thresholds as the main page's getGradeLetter.
function getGradeLetter(score: number): string {
  if (score >= 85) return "S";
  if (score >= 70) return "A";
  if (score >= 55) return "B";
  if (score >= 40) return "C";
  if (score >= 25) return "D";
  if (score >= 10) return "E";
  return "F";
}

const BUTTON_RING_SCORE_HEX: Record<StatusColor, string> = {
  green: "#24bd89",
  yellow: "#eab308",
  red: "#ef4444",
};

// Same grade -> {segments, color} mapping as the main page's
// GRADE_RING_CONFIG: S = all 6 segments green, A = 5 green, B = 4 yellow,
// C = 3 yellow, D = 2 red, E = 1 red, F = 0 segments.
const BUTTON_GRADE_RING_CONFIG: Record<
  string,
  { segments: number; color: StatusColor }
> = {
  S: { segments: 6, color: "green" },
  A: { segments: 5, color: "green" },
  B: { segments: 4, color: "yellow" },
  C: { segments: 3, color: "yellow" },
  D: { segments: 2, color: "red" },
  E: { segments: 1, color: "red" },
  F: { segments: 0, color: "red" },
};

// Small segmented ring shown to the left of each sidebar button's label,
// filled in according to that body part's grade, with the grade letter
// itself centered inside the ring.
function ButtonGradeRing({ score }: { score: number }) {
  const gradeLetter = getGradeLetter(score);
  const config = BUTTON_GRADE_RING_CONFIG[gradeLetter];
  const hex = BUTTON_RING_SCORE_HEX[config.color];

  return (
    <span className="relative inline-flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center">
      <svg
        className="absolute inset-0 h-full w-full -rotate-90"
        viewBox="0 0 60 60"
      >
        {Array.from({ length: BUTTON_RING_SEGMENT_COUNT }).map((_, i) => {
          const isFilled = i < config.segments;
          return (
            <circle
              key={i}
              cx="30"
              cy="30"
              r={BUTTON_RING_RADIUS}
              fill="none"
              stroke={isFilled ? hex : BUTTON_RING_TRACK_COLOR}
              strokeWidth="6"
              strokeDasharray={`${BUTTON_RING_SEGMENT_LENGTH} ${
                BUTTON_RING_CIRCUMFERENCE - BUTTON_RING_SEGMENT_LENGTH
              }`}
              strokeDashoffset={
                -(i * (BUTTON_RING_SEGMENT_LENGTH + BUTTON_RING_SEGMENT_GAP))
              }
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <span
        className="relative text-sm sm:text-[12px] font-semibold leading-none"
        style={{ color: hex }}
      >
        {gradeLetter}
      </span>
    </span>
  );
}

/**
 * The Blender material-slot name a mesh was exported with. Read from the
 * GLB's original material the first time, then remembered in userData --
 * PosableModel swaps every mesh's material for an occluder, so after that
 * the original material (and its name) is gone. Remembering it keeps the
 * regions working if the setup effect runs again on the same cached scene
 * (React StrictMode, hot reload, remount).
 */
function getRegionName(mesh: Mesh): string {
  if (typeof mesh.userData.regionName !== "string") {
    const original = mesh.material as Material | Material[] | undefined;
    const first = Array.isArray(original) ? original[0] : original;
    mesh.userData.regionName = first?.name ?? "";
  }
  return mesh.userData.regionName as string;
}

// ---------------------------------------------------------------------
// Crevice darkening (per-vertex ambient occlusion, baked in-browser).
//
// Real-time lights only look at which way a surface faces, never at
// whether the body itself is in the way -- so the inside walls of the
// nostrils (and ears, eye sockets, between fingers) get lit by every
// light they face. To fix that, every vertex gets a 0..1 "how open is
// this point" value: 1 out in the open, near 0 deep inside a cavity. The
// dot shader multiplies ALL of the light by it.
//
// Computed once on load by casting short rays from each vertex out over
// the hemisphere around its normal, in the GLB's rest pose. It runs in a
// background worker alongside the dot placement (see dotBake.ts), is
// saved in the browser for return visits (see dotBakeCache.ts), and fades
// in when done.
// ---------------------------------------------------------------------

// Rays per vertex. More = smoother, slower load.
const AO_RAY_COUNT = 16;
// How far a ray looks for blocking geometry, in the GLB's own unscaled
// units. 0.08 only catches nostrils, ears and eye sockets; 0.25 (~9cm)
// also darkens broader areas -- armpits, under the chin and breasts, the
// neck, between the legs -- for a more sculpted look.
const AO_RAY_DISTANCE = 0.25;
// Nudges each ray's start off the surface so it doesn't hit its own
// triangle. Same units as AO_RAY_DISTANCE.
const AO_RAY_BIAS = 0.002;
// How dark the darkest crevices get: 0 = off, 1 = pure black. Clamped to
// 0..1 in the shader.
const AO_STRENGTH = 0.8;
// Which baked values count as a crevice. Anything at or below
// AO_DARK_BELOW gets the full AO_STRENGTH darkening, anything at or above
// AO_LIGHT_ABOVE gets none, smoothly in between.
const AO_DARK_BELOW = 0.02;
const AO_LIGHT_ABOVE = 1.3;
// Fade-in speed once the bake finishes.
const AO_FADE_SPEED = 3;

/**
 * The body's own (source) meshes: every mesh in the GLB scene, but never
 * the dot clouds PosableModel adds next to them.
 */
function collectBodyMeshes(scene: Group): Mesh[] {
  const meshes: Mesh[] = [];
  scene.traverse((obj) => {
    const mesh = obj as Mesh;
    if (!mesh.isMesh || mesh.userData.isDotCloud) return;
    const { position, normal } = mesh.geometry.attributes;
    if (position && normal) meshes.push(mesh);
  });
  return meshes;
}

/**
 * Every body mesh merged into one triangle soup, in one shared space --
 * the input to both the crevice-darkening bake and the dot placement (see
 * dotBake.ts), so a ray can hit (or be blocked by) any material slot.
 *
 * The shared space is the FIRST skinned mesh's own geometry space, NOT the
 * scene's: the body is skinned under an "Armature" node scaled ~0.026,
 * which the bones cancel out at render time -- so in scene space the
 * bind-pose geometry is ~38x too small and every AO_* / DOT_* distance
 * would be off by that much. In geometry space the body is ~4.43 units
 * tall (y up, facing +z), which is what those constants are tuned against.
 */
interface MergedSurface {
  meshes: Mesh[];
  // Where each mesh's vertices start in the merged arrays.
  vertOffsets: number[];
  // Index into `meshes` for every merged vertex.
  vertexMesh: Uint16Array;
  // Reference space -> each mesh's own geometry space, as a uniform
  // scale factor (distances only).
  referenceToMeshScale: number[];
  positions: Float32Array;
  normals: Float32Array;
  index: Uint32Array;
  vertTotal: number;
  indexTotal: number;
}

/**
 * Where a skinned mesh's geometry is drawn when moved by bone `boneIndex`
 * alone (geometry -> world). A skinned mesh is placed by its bones, not
 * its node transform -- the bind matrices cancel that out (here: the
 * Armature's 0.026 scale) -- so this, not matrixWorld, is its real space.
 */
function boneSkinningMatrix(
  mesh: SkinnedMesh,
  boneIndex: number,
  target: Matrix4,
): Matrix4 {
  const bone = mesh.skeleton.bones[boneIndex];
  if (mesh.bindMode === "attached") {
    // Drawn as matrixWorld * bindMatrixInverse * bone * boneInverse *
    // bindMatrix, where three keeps bindMatrixInverse = matrixWorld^-1 --
    // but only refreshes it while drawing a frame, so it can be stale
    // before the first one. The first two cancel, so skip them.
    return target
      .copy(bone.matrixWorld)
      .multiply(mesh.skeleton.boneInverses[boneIndex])
      .multiply(mesh.bindMatrix);
  }
  return target
    .copy(mesh.matrixWorld)
    .multiply(mesh.bindMatrixInverse)
    .multiply(bone.matrixWorld)
    .multiply(mesh.skeleton.boneInverses[boneIndex])
    .multiply(mesh.bindMatrix);
}

/**
 * Maps `mesh`'s own geometry into `reference`'s geometry space (its
 * bind-pose shape), whatever pose the skeleton is in right now:
 * - another skinned mesh: through their shared skinning;
 * - a plain mesh hanging off one of the bones (e.g. a cap parented to the
 *   head): through THAT bone's skinning, so it lands on the skin it rides
 *   with even if a pose has already started blending in;
 * - anything else: through the root bone's skinning.
 */
function meshToReferenceMatrix(
  mesh: Mesh,
  reference: Mesh,
  target: Matrix4,
): Matrix4 {
  const ref = reference as SkinnedMesh;
  if (!ref.isSkinnedMesh || !ref.skeleton) {
    return target
      .copy(reference.matrixWorld)
      .invert()
      .multiply(mesh.matrixWorld);
  }
  const skinning = new Matrix4();
  const skinned = mesh as SkinnedMesh;
  if (skinned.isSkinnedMesh && skinned.skeleton) {
    boneSkinningMatrix(ref, 0, target).invert();
    return target.multiply(boneSkinningMatrix(skinned, 0, skinning));
  }
  let boneIndex = 0;
  for (let p = mesh.parent; p; p = p.parent) {
    const index = ref.skeleton.bones.indexOf(p as Bone);
    if (index >= 0) {
      boneIndex = index;
      break;
    }
  }
  return boneSkinningMatrix(ref, boneIndex, target)
    .invert()
    .multiply(mesh.matrixWorld);
}

function buildMergedSurface(meshes: Mesh[]): MergedSurface {
  for (const mesh of meshes) mesh.updateWorldMatrix(true, false);
  for (const mesh of meshes) {
    (mesh as SkinnedMesh).skeleton?.bones.forEach((bone) =>
      bone.updateWorldMatrix(true, false),
    );
  }
  // The body (first skinned mesh) defines the shared space -- caps or
  // props parented to its bones can come first in the scene traversal.
  const reference =
    meshes.find((mesh) => (mesh as SkinnedMesh).isSkinnedMesh) ?? meshes[0];
  let vertTotal = 0;
  let indexTotal = 0;
  for (const mesh of meshes) {
    const count = mesh.geometry.attributes.position.count;
    vertTotal += count;
    indexTotal += mesh.geometry.index?.count ?? count;
  }
  const positions = new Float32Array(vertTotal * 3);
  const normals = new Float32Array(vertTotal * 3);
  const index = new Uint32Array(indexTotal);
  const vertexMesh = new Uint16Array(vertTotal);
  const vertOffsets: number[] = [];
  const referenceToMeshScale: number[] = [];
  const toReference = new Matrix4();
  const normalMatrix = new Matrix3();
  const scale = new Vector3();
  const v = new Vector3();
  let vertOffset = 0;
  let indexOffset = 0;
  meshes.forEach((mesh, meshIndex) => {
    const { position, normal } = mesh.geometry.attributes;
    meshToReferenceMatrix(mesh, reference, toReference);
    normalMatrix.getNormalMatrix(toReference);
    scale.setFromMatrixScale(toReference);
    referenceToMeshScale.push(3 / (scale.x + scale.y + scale.z));
    vertOffsets.push(vertOffset);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(toReference);
      v.toArray(positions, (vertOffset + i) * 3);
      v.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
      v.toArray(normals, (vertOffset + i) * 3);
      vertexMesh[vertOffset + i] = meshIndex;
    }
    const srcIndex = mesh.geometry.index;
    const count = srcIndex?.count ?? position.count;
    for (let i = 0; i < count; i++) {
      index[indexOffset + i] = (srcIndex ? srcIndex.getX(i) : i) + vertOffset;
    }
    vertOffset += position.count;
    indexOffset += count;
  });

  return {
    meshes,
    vertOffsets,
    vertexMesh,
    referenceToMeshScale,
    positions,
    normals,
    index,
    vertTotal,
    indexTotal,
  };
}

// ---------------------------------------------------------------------
// Dot cloud. The body itself is never drawn in color. Instead, thousands
// of points are pinned to its skin (placed once, on a regular grid), and
// each point is drawn as a flat round dot that always faces the screen --
// never tilted with the skin -- sized by how brightly that spot is lit.
// Dots at the silhouette simply overhang it.
// ---------------------------------------------------------------------

// Sealed-cavity culling. Patching a hole (mouth, nostrils, eyes) with a
// cap mesh leaves the old inner surfaces behind it, and the grid rays
// would dot those too. So every candidate dot first checks it can see out
// of the body: rays fan out over the side its normal faces, then the
// other side (in case a normal is flipped), and the dot is kept once
// DOT_ESCAPE_RAYS_NEEDED of them leave the model without hitting anything.
const DOT_ESCAPE_RAY_COUNT = 16; // per side
// Needing more than one escape keeps a hairline gap between a cap and the
// skin from rescuing the cavity behind it.
const DOT_ESCAPE_RAYS_NEEDED = 2;

// Seams between the three grids. Each grid owns the skin that faces its
// axis most, but the grids' lattices don't line up where two meet, which
// left missing rows along the seams. So each grid also dots a band past
// its own region -- wherever its axis is at least DOT_SEAM_OVERLAP x the
// dominant one -- and then any dot closer than DOT_MIN_GAP spacings to a
// better placed one is dropped.
const DOT_SEAM_OVERLAP = 0.9;
const DOT_MIN_GAP = 0.75;
// Dots whose grid isn't at least this many times more head-on than the
// next grid count as "near a seam".
const DOT_SEAM_BAND = 1.7;
// Where a grid meets the skin at an angle, its dots spread out. Each dot
// measures how far its neighbours are and grows by that much (capped
// here), so slanted skin looks as full as the rest.
const DOT_SPREAD_MAX = 1.8;

// All the knobs above, as handed to the background bake (dotBake.ts).
// Changing any of them also changes the saved-result key, so the next
// load recomputes instead of reusing an old bake.
const DOT_PLACEMENT_PARAMS: DotPlacementParams = {
  spacing: DOT_SPACING,
  seamOverlap: DOT_SEAM_OVERLAP,
  minGap: DOT_MIN_GAP,
  seamBand: DOT_SEAM_BAND,
  spreadMax: DOT_SPREAD_MAX,
  escapeRayCount: DOT_ESCAPE_RAY_COUNT,
  escapeRaysNeeded: DOT_ESCAPE_RAYS_NEEDED,
  rayBias: AO_RAY_BIAS,
};
const OCCLUSION_PARAMS: OcclusionParams = {
  rayCount: AO_RAY_COUNT,
  rayDistance: AO_RAY_DISTANCE,
  rayBias: AO_RAY_BIAS,
};

/** The dots pinned to one body mesh (see DotCloudArrays), and that mesh. */
interface DotCloudData extends DotCloudArrays {
  source: Mesh;
  // Multiplies DOT_SPACING (reference-space units) into this mesh's own
  // geometry units.
  referenceToMeshScale: number;
}

/** The merged surface as the background bake needs it (plain arrays only). */
function toBakeSurface(surface: MergedSurface): BakeSurface {
  return {
    positions: surface.positions,
    normals: surface.normals,
    index: surface.index,
    vertexMesh: surface.vertexMesh,
    vertOffsets: surface.vertOffsets,
  };
}

/** One attribute of a mesh as plain numbers, exactly as stored (or null). */
function copyAttribute(
  attribute:
    | { count: number; getComponent: (index: number, k: number) => number }
    | undefined,
  itemSize: number,
): Float64Array | null {
  if (!attribute) return null;
  const values = new Float64Array(attribute.count * itemSize);
  for (let i = 0; i < attribute.count; i++) {
    for (let k = 0; k < itemSize; k++) {
      values[i * itemSize + k] = attribute.getComponent(i, k);
    }
  }
  return values;
}

// ---------------------------------------------------------------------
// Everything one model's dots need, worked out ONCE per loaded model and
// kept for as long as the model stays loaded: switching to the other
// model and back, or a model prepared ahead of time (see ModelPrewarm),
// reuses it instantly.
//
// Where the dot placement and crevice darkening come from, first that has
// them for exactly this model and these knobs:
//   1. the browser's own saved copy (see dotBakeCache.ts);
//   2. the file shipped with the site (see dotBakeFile.ts);
//   3. computed now, in background workers (see dotBake.ts).
// The drawable arrays and highlight fields are then built in a worker too
// (see dotClouds.ts), so the page never stalls.
// ---------------------------------------------------------------------
interface PreparedDots {
  // One entry per body mesh (some may have no dots).
  clouds: Promise<DotCloudData[]>;
  // Per-vertex openness of each body mesh. Can land after `clouds`.
  occlusion: Promise<Map<Mesh, Float32Array>>;
}
const preparedDots = new WeakMap<Group, PreparedDots>();

function prepareDots(scene: Group, model: ModelConfig): PreparedDots {
  const existing = preparedDots.get(scene);
  if (existing) return existing;

  const meshes = collectBodyMeshes(scene);
  if (meshes.length === 0) {
    return { clouds: Promise.resolve([]), occlusion: Promise.resolve(new Map()) };
  }
  const surface = buildMergedSurface(meshes);
  const bakeSurface = toBakeSurface(surface);
  const key = dotBakeKey(bakeSurface, DOT_PLACEMENT_PARAMS, OCCLUSION_PARAMS);
  const isDev = process.env.NODE_ENV === "development";
  // Shows up in the browser's Performance panel (and
  // performance.getEntriesByType("mark")): how long each step took.
  const mark = (step: string) => performance.mark(`dots ${step} ${model.path}`);
  mark("start");

  const bake = (async () => {
    const saved = await loadDotBake(model.path, key);
    if (saved) {
      // Development: keep the shipped file in step with the knobs.
      if (isDev) {
        void loadDotBakeFile(model.path, key).then((file) => {
          if (!file) void saveDotBakeFile(model.path, saved);
        });
      }
      return {
        dots: Promise.resolve(saved.dots),
        occlusion: Promise.resolve(saved.occlusion),
      };
    }

    const shipped = await loadDotBakeFile(model.path, key);
    if (shipped) {
      void saveDotBake(model.path, { key, ...shipped });
      return {
        dots: Promise.resolve(shipped.dots),
        occlusion: Promise.resolve(shipped.occlusion),
      };
    }

    // Neither -- compute both, in parallel. The dots show as soon as
    // they're ready; the darkening is applied once it is in.
    const dotsTask = runDotBake({
      job: "dots",
      surface: bakeSurface,
      params: DOT_PLACEMENT_PARAMS,
    });
    const occlusionTask = runDotBake({
      job: "occlusion",
      surface: bakeSurface,
      params: OCCLUSION_PARAMS,
    });
    void Promise.all([dotsTask.result, occlusionTask.result]).then(
      ([dots, occlusion]) => {
        const computed = { key, dots, occlusion };
        void saveDotBake(model.path, computed);
        if (isDev) void saveDotBakeFile(model.path, computed);
      },
      () => {
        /* reported where the results are used */
      },
    );
    return { dots: dotsTask.result, occlusion: occlusionTask.result };
  })();

  // (Areas are not material slots: their dots are worked out further
  // down, from where each vertex is.)
  const regions = Array.from(
    new Set(
      Object.values(model.highlightRegionNames).filter(
        (name): name is string => !!name && !model.dotAreas[name],
      ),
    ),
  ).map((name) => ({
    name,
    radius: model.highlightBlendRadiusOverrides[name] ?? HIGHLIGHT_BLEND_RADIUS,
  }));

  const clouds = bake
    .then((source) => source.dots)
    .then((placed) => {
      mark("placed");
      return runDotBake({
          job: "clouds",
          meshes: meshes.map((mesh) => {
            const { geometry } = mesh;
            return {
              positions: copyAttribute(geometry.attributes.position, 3)!,
              normals: copyAttribute(geometry.attributes.normal, 3)!,
              skinIndex: copyAttribute(geometry.getAttribute("skinIndex"), 4),
              skinWeight: copyAttribute(geometry.getAttribute("skinWeight"), 4),
              regionName: getRegionName(mesh),
            };
          }),
          referencePositions: surface.positions,
          vertOffsets: surface.vertOffsets,
          placed,
          regions,
        }).result;
    })
    .then((arrays) => {
      // The dot areas: how far inside the area each vertex is (by its
      // rest position, in meters), carried over to the dots.
      for (const [name, area] of Object.entries(model.dotAreas)) {
        arrays.forEach((cloud, meshIndex) => {
          const start = surface.vertOffsets[meshIndex];
          const count = meshes[meshIndex].geometry.attributes.position.count;
          const weights = new Float32Array(count);
          for (let i = 0; i < count; i++) {
            const at = (start + i) * 3;
            weights[i] = dotAreaWeight(
              area,
              surface.positions[at] * model.scale,
              surface.positions[at + 1] * model.scale,
              surface.positions[at + 2] * model.scale,
            );
          }
          cloud.fields[name] = interpolateToDots(weights, cloud);
        });
      }
      mark("ready");
      return arrays.map((cloud, meshIndex) => ({
        ...cloud,
        source: meshes[meshIndex],
        referenceToMeshScale: surface.referenceToMeshScale[meshIndex],
      }));
    });

  const occlusion = bake
    .then((source) => source.occlusion)
    .then((values) => {
      // Split the merged per-vertex values back out per body mesh.
      const perMesh = new Map<Mesh, Float32Array>();
      meshes.forEach((mesh, meshIndex) => {
        const start = surface.vertOffsets[meshIndex];
        const count = mesh.geometry.attributes.position.count;
        perMesh.set(mesh, values.slice(start, start + count));
      });
      return perMesh;
    });

  const prepared: PreparedDots = { clouds, occlusion };
  preparedDots.set(scene, prepared);
  // A failure is reported by whoever uses the result; forget it here so
  // the next mount tries again.
  const forget = () => {
    if (preparedDots.get(scene) === prepared) preparedDots.delete(scene);
  };
  clouds.catch(forget);
  occlusion.catch(forget);
  return prepared;
}

// Uniforms shared by every dot cloud's material, so changing a value once
// (e.g. easing uBlend in useFrame) updates every dot at once.
interface DotUniforms {
  [name: string]: { value: unknown };
  uBlend: { value: number };
  uAOStrength: { value: number };
  uAODarkBelow: { value: number };
  uAOLightAbove: { value: number };
  uDotColor: { value: Color };
  uHighlightColorFrom: { value: Color };
  uHighlightColorTo: { value: Color };
  uDotSpacing: { value: number };
  uDotMinRadius: { value: number };
  uDotMaxRadius: { value: number };
  uDotMinOpacity: { value: number };
  uDotMaxOpacity: { value: number };
  uDotLightDark: { value: number };
  uDotLightBright: { value: number };
  uDotHighlightGrow: { value: number };
  uDotHighlightOpacity: { value: number };
  uDotColorHighlightOpacity: { value: number };
  uImageModeFrom: { value: number };
  uImageModeTo: { value: number };
  uDotOcclusionTolerance: { value: number };
  uReveal: { value: number };
  uBodyDepth: { value: Texture | null };
  uResolution: { value: Vector2 };
  uCameraNear: { value: number };
  uCameraFar: { value: number };
  uKeyLightDirection: { value: Vector3 };
  uKeyLightIntensity: { value: number };
  uKeyShadowMap: { value: Texture | null };
  uKeyShadowMatrix: { value: Matrix4 };
  uKeyShadowDepthRange: { value: number };
  uKeyShadowStrength: { value: number };
  uKeyShadowSoftness: { value: number };
  uKeyShadowNormalOffset: { value: number };
  uKeyShadowBias: { value: number };
}

function createDotUniforms(): DotUniforms {
  return {
    uBlend: { value: 0 },
    // Starts at 0 (no crevice darkening) and eases up to AO_STRENGTH in
    // useFrame once the occlusion bake has finished.
    uAOStrength: { value: 0 },
    uAODarkBelow: { value: AO_DARK_BELOW },
    uAOLightAbove: { value: AO_LIGHT_ABOVE },
    uDotColor: { value: new Color(DOT_COLOR) },
    // The color the dots of a region turn when it has no picture: the
    // region being left (From) and the one being shown (To) can each have
    // their own (see VIEW_HIGHLIGHT_COLORS).
    uHighlightColorFrom: { value: new Color(HIGHLIGHT_COLOR) },
    uHighlightColorTo: { value: new Color(HIGHLIGHT_COLOR) },
    uDotSpacing: { value: DOT_SPACING },
    uDotMinRadius: { value: DOT_MIN_RADIUS },
    uDotMaxRadius: { value: DOT_MAX_RADIUS },
    uDotMinOpacity: { value: DOT_MIN_OPACITY },
    uDotMaxOpacity: { value: DOT_MAX_OPACITY },
    uDotLightDark: { value: DOT_LIGHT_DARK },
    uDotLightBright: { value: DOT_LIGHT_BRIGHT },
    uDotHighlightGrow: { value: DOT_HIGHLIGHT_GROW },
    uDotHighlightOpacity: { value: DOT_HIGHLIGHT_OPACITY },
    uDotColorHighlightOpacity: { value: DOT_COLOR_HIGHLIGHT_OPACITY },
    // 1 = the region's organ image is shown (its dots fade out), 0 = it
    // isn't (its dots change color) -- for the region being faded FROM and
    // the one being faded TO. Set when the view or "Hide organs" changes.
    uImageModeFrom: { value: 0 },
    uImageModeTo: { value: 0 },
    uDotOcclusionTolerance: { value: DOT_OCCLUSION_TOLERANCE },
    // 0 -> 1 fade-in once the dots have been placed.
    uReveal: { value: 0 },
    // Filled in every frame by PosableModel's render pass.
    uBodyDepth: { value: null },
    uResolution: { value: new Vector2(1, 1) },
    uCameraNear: { value: 0.1 },
    uCameraFar: { value: 1000 },
    // World-space direction toward the key light (see KEY_LIGHT_POS).
    uKeyLightDirection: { value: new Vector3(...KEY_LIGHT_POS).normalize() },
    uKeyLightIntensity: { value: KEY_LIGHT_INTENSITY },
    // Set up by PosableModel's key-light shadow pass.
    uKeyShadowMap: { value: null },
    uKeyShadowMatrix: { value: new Matrix4() },
    uKeyShadowDepthRange: { value: 1 },
    uKeyShadowStrength: { value: KEY_SHADOW_STRENGTH },
    // As a fraction of the shadow map's width.
    uKeyShadowSoftness: {
      value: KEY_SHADOW_SOFTNESS / (2 * KEY_SHADOW_EXTENT),
    },
    uKeyShadowNormalOffset: { value: KEY_SHADOW_NORMAL_OFFSET },
    uKeyShadowBias: { value: KEY_SHADOW_BIAS },
  };
}

/**
 * The body's own material: invisible. It writes depth but no color, so
 * the page background shows through it. PosableModel renders the body
 * with it into a depth texture every frame, which each dot checks to know
 * whether the body hides it (the back of the torso, the far arm) -- that's
 * what stops the dots looking x-rayed.
 */
function createOccluderMaterial(regionName: string): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    colorWrite: false,
    // Never shown, so skip fog / tone mapping (they'd otherwise make three
    // swap shader programs between the depth pass and the screen pass).
    fog: false,
    toneMapped: false,
  });
  material.name = `${regionName}-occluder`;
  material.userData.dotLook = true;
  return material;
}

// Each dot is one screen-facing quad (4 corners of aCorner, -1..1),
// instanced once per dot. All the per-dot data -- anchor (position),
// normal, bones, crevice darkening, highlight weights -- is per instance.
const DOT_VERTEX_SHADER = /* glsl */ `
  #include <common>
  #include <packing>
  #include <lights_pars_begin>
  #include <skinning_pars_vertex>

  attribute vec2 aCorner;
  attribute float aOcclusion;
  attribute float aHighlightFrom;
  attribute float aHighlightTo;
  attribute float aSpread;

  uniform float uBlend;
  uniform float uAOStrength;
  uniform float uAODarkBelow;
  uniform float uAOLightAbove;
  uniform vec3 uDotColor;
  uniform vec3 uHighlightColorFrom;
  uniform vec3 uHighlightColorTo;
  uniform float uDotSpacing;
  uniform float uReferenceToMeshScale;
  uniform float uDotMinRadius;
  uniform float uDotMaxRadius;
  uniform float uDotMinOpacity;
  uniform float uDotMaxOpacity;
  uniform float uDotLightDark;
  uniform float uDotLightBright;
  uniform float uDotHighlightGrow;
  uniform float uDotHighlightOpacity;
  uniform float uDotColorHighlightOpacity;
  uniform float uImageModeFrom;
  uniform float uImageModeTo;
  uniform float uDotOcclusionTolerance;
  uniform float uReveal;
  uniform sampler2D uBodyDepth;
  uniform vec2 uResolution;
  uniform float uCameraNear;
  uniform float uCameraFar;
  uniform vec3 uKeyLightDirection;
  uniform float uKeyLightIntensity;
  uniform sampler2D uKeyShadowMap;
  uniform mat4 uKeyShadowMatrix;
  uniform float uKeyShadowDepthRange;
  uniform float uKeyShadowStrength;
  uniform float uKeyShadowSoftness;
  uniform float uKeyShadowNormalOffset;
  uniform float uKeyShadowBias;

  // Poisson-disk taps (unit disk) for the soft shadow edge.
  const int KEY_SHADOW_TAPS = 12;
  const vec2 KEY_SHADOW_DISK[ 12 ] = vec2[ 12 ](
    vec2( -0.326, -0.406 ), vec2( -0.840, -0.074 ), vec2( -0.696, 0.457 ),
    vec2( -0.203, 0.621 ), vec2( 0.962, -0.195 ), vec2( 0.473, -0.480 ),
    vec2( 0.519, 0.767 ), vec2( 0.185, -0.893 ), vec2( 0.507, 0.064 ),
    vec2( 0.896, 0.412 ), vec2( -0.322, -0.933 ), vec2( -0.792, -0.598 )
  );

  // How much of the key light reaches this world-space point on the skin:
  // 1 = fully lit, 0 = fully in the body's own shadow. Compares the point's
  // depth (seen from the light) with the key-light depth pass, at several
  // nearby spots for a soft edge.
  float keyLightVisibility( vec3 worldPos, vec3 worldNormal ) {
    vec4 lightClip = uKeyShadowMatrix * vec4( worldPos + worldNormal * uKeyShadowNormalOffset, 1.0 );
    vec3 coord = lightClip.xyz / lightClip.w * 0.5 + 0.5;
    if ( any( lessThan( coord, vec3( 0.0 ) ) ) || any( greaterThan( coord, vec3( 1.0 ) ) ) ) return 1.0;
    float depth = coord.z * uKeyShadowDepthRange - uKeyShadowBias;
    float lit = 0.0;
    for ( int i = 0; i < KEY_SHADOW_TAPS; i ++ ) {
      vec2 uv = coord.xy + KEY_SHADOW_DISK[ i ] * uKeyShadowSoftness;
      float blocker = textureLod( uKeyShadowMap, uv, 0.0 ).r * uKeyShadowDepthRange;
      lit += step( depth, blocker );
    }
    return lit / float( KEY_SHADOW_TAPS );
  }

  varying vec2 vCorner;
  varying float vRadiusPx;
  varying float vQuadPx;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vCorner = aCorner;
    vRadiusPx = 0.0;
    vQuadPx = 1.0;
    vAlpha = 0.0;
    vColor = uDotColor;

    // Skin the dot's anchor and normal exactly like the body's own
    // vertices, so it stays pinned to the same spot in every pose.
    #include <skinbase_vertex>
    #include <beginnormal_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>

    vec4 anchor = modelViewMatrix * vec4( transformed, 1.0 );
    vec3 viewNormal = normalize( transformedNormal );

    // Size of one geometry unit in view space (bones and the model's
    // scale included), to turn DOT_SPACING into on-screen size.
    mat3 toView = mat3( modelViewMatrix );
    #ifdef USE_SKINNING
      toView = toView * mat3( skinMatrix );
    #endif
    float viewPerUnit = ( length( toView[ 0 ] ) + length( toView[ 1 ] ) + length( toView[ 2 ] ) ) / 3.0;
    float spacingView = uDotSpacing * uReferenceToMeshScale * viewPerUnit;

    // How brightly this spot of skin is lit: the same lights the scene
    // has (hemisphere + every directional light), diffuse only, times
    // the baked crevice darkening.
    vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
    #if NUM_HEMI_LIGHTS > 0
      #pragma unroll_loop_start
      for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
        irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], viewNormal );
      }
      #pragma unroll_loop_end
    #endif
    #if NUM_DIR_LIGHTS > 0
      IncidentLight directLight;
      #pragma unroll_loop_start
      for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
        getDirectionalLightInfo( directionalLights[ i ], directLight );
        irradiance += saturate( dot( viewNormal, directLight.direction ) ) * directLight.color;
      }
      #pragma unroll_loop_end
    #endif
    // The key light, with the body's cast shadows (only tested where it
    // can reach at all -- the turned-away side is dark either way).
    vec3 keyDirection = normalize( ( viewMatrix * vec4( uKeyLightDirection, 0.0 ) ).xyz );
    float keyNdotL = saturate( dot( viewNormal, keyDirection ) );
    if ( keyNdotL > 0.0 ) {
      vec3 worldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
      // View -> world for directions is the transpose (pure rotation).
      vec3 worldNormal = normalize( viewNormal * mat3( viewMatrix ) );
      float visibility = mix( 1.0, keyLightVisibility( worldPos, worldNormal ), uKeyShadowStrength );
      irradiance += vec3( keyNdotL * visibility * uKeyLightIntensity );
    }
    float creviceOpen = smoothstep( uAODarkBelow, uAOLightAbove, aOcclusion );
    float lightLevel = dot( irradiance * RECIPROCAL_PI, vec3( 0.2126, 0.7152, 0.0722 ) );
    lightLevel *= mix( 1.0, creviceOpen, clamp( uAOStrength, 0.0, 1.0 ) );

    // 1 = in shadow (biggest, strongest dot), 0 = fully lit (smallest).
    float shade = 1.0 - smoothstep( uDotLightDark, uDotLightBright, lightLevel );
    float highlightFrom = aHighlightFrom * ( 1.0 - uBlend );
    float highlightTo = aHighlightTo * uBlend;
    float highlight = clamp( highlightFrom + highlightTo, 0.0, 1.0 );
    // How much of that highlight is "fade out under the organ image" and
    // how much is "change color" (image hidden, or none for the region).
    float fadeAmount = highlightFrom * uImageModeFrom + highlightTo * uImageModeTo;
    float fadeWeight = clamp( fadeAmount, 0.0, 1.0 );
    // Past 1 (only a dot area with a strength above 1 gets there): the
    // rest of the way to invisible.
    float fadeAway = clamp( fadeAmount - 1.0, 0.0, 1.0 );
    float colorWeight = clamp( highlight - fadeWeight, 0.0, 1.0 );
    // Scaled up where the grid's dots are spread out (slanted skin).
    float radius = mix( uDotMinRadius, uDotMaxRadius, shade ) * aSpread;
    radius = max( radius * mix( 1.0, uDotHighlightGrow, highlight ), 0.0 );
    float opacity = mix( uDotMinOpacity, uDotMaxOpacity, shade );
    // Inside the selected region the dots either get stronger (and
    // colored, below) or fade out under the organ image.
    opacity = clamp( mix( opacity, max( opacity, uDotColorHighlightOpacity ), colorWeight ), 0.0, 1.0 );
    opacity *= mix( 1.0, uDotHighlightOpacity, fadeWeight );
    opacity *= 1.0 - fadeAway;

    // Dots on skin facing away from the camera are on the far side of
    // the body -- hide them (softly, so nothing pops at the silhouette).
    float facing = dot( viewNormal, normalize( -anchor.xyz ) );
    float frontFacing = smoothstep( -0.15, 0.0, facing );

    // Is the body itself in front of this dot (an arm across the chest,
    // the torso in front of the far arm)? Compare the dot's depth with
    // the body's depth at the same pixel, from this frame's depth pass.
    float pxPerView = projectionMatrix[ 1 ][ 1 ] * 0.5 * uResolution.y / max( -anchor.z, 1e-5 );
    vec4 anchorClip = projectionMatrix * anchor;
    vec2 anchorUv = anchorClip.xy / anchorClip.w * 0.5 + 0.5;
    ivec2 texel = ivec2( clamp( floor( anchorUv * uResolution ), vec2( 0.0 ), uResolution - 1.0 ) );
    float bodyDepth = texelFetch( uBodyDepth, texel, 0 ).r;
    float bodyViewZ = perspectiveDepthToViewZ( bodyDepth, uCameraNear, uCameraFar );
    float bodyInFront = bodyViewZ - anchor.z;
    // The dot sits ON the body's surface, so allow a little slack -- more
    // where the skin turns edge-on and one pixel spans a lot of depth.
    float tolerance = uDotOcclusionTolerance * spacingView + 2.0 / ( pxPerView * max( facing, 0.1 ) );
    float unoccluded = 1.0 - smoothstep( tolerance, 2.0 * tolerance, bodyInFront );

    // On-screen radius in pixels. Dots too small to draw cleanly are drawn
    // at 0.6px and made fainter instead, so they never flicker.
    float radiusPx = radius * spacingView * pxPerView;
    float drawPx = max( radiusPx, 0.6 );
    float alpha = opacity * frontFacing * unoccluded * clamp( uReveal, 0.0, 1.0 );
    alpha *= min( 1.0, ( radiusPx * radiusPx ) / ( drawPx * drawPx ) );

    if ( alpha < 0.004 ) {
      // Hidden: push the quad outside the clip volume so nothing is drawn.
      gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
      return;
    }

    // A flat quad facing the screen (offset in view space, parallel to
    // the image plane), 1px larger than the dot for its anti-aliased edge.
    float quadPx = drawPx + 1.0;
    vec4 corner = anchor;
    corner.xy += aCorner * ( quadPx / pxPerView );
    gl_Position = projectionMatrix * corner;

    vRadiusPx = drawPx;
    vQuadPx = quadPx;
    vAlpha = alpha;
    // The color: the outgoing region's and the incoming one's, each by
    // how much of the color change is theirs.
    float colorFrom = highlightFrom * ( 1.0 - uImageModeFrom );
    float colorTo = highlightTo * ( 1.0 - uImageModeTo );
    vec3 highlightColor = mix( uHighlightColorFrom, uHighlightColorTo, colorTo / max( colorFrom + colorTo, 1e-5 ) );
    vColor = mix( uDotColor, highlightColor, colorWeight );
  }
`;

const DOT_FRAGMENT_SHADER = /* glsl */ `
  #include <common>

  varying vec2 vCorner;
  varying float vRadiusPx;
  varying float vQuadPx;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    // Distance from the dot's center in pixels -> a perfectly round dot
    // with a 1px anti-aliased edge.
    float distPx = length( vCorner ) * vQuadPx;
    float alpha = clamp( vRadiusPx + 0.5 - distPx, 0.0, 1.0 ) * vAlpha;
    if ( alpha < 0.004 ) discard;
    gl_FragColor = vec4( vColor, alpha );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createDotCloudMaterial(
  uniforms: DotUniforms,
  referenceToMeshScale: number,
): ShaderMaterial {
  const material = new ShaderMaterial({
    uniforms: {
      // Fresh copies of three's light uniforms (filled in by the renderer)
      // plus the shared dot uniforms, by reference.
      ...UniformsUtils.clone(UniformsLib.lights),
      ...uniforms,
      uReferenceToMeshScale: { value: referenceToMeshScale },
    },
    vertexShader: DOT_VERTEX_SHADER,
    fragmentShader: DOT_FRAGMENT_SHADER,
    lights: true,
    transparent: true,
    // The quads are built facing the screen in view space, so they're
    // never really back-facing -- but three flips the winding test for
    // mirrored meshes (negative scale), which would cull every dot on them.
    side: DoubleSide,
    // Visibility comes from the body depth texture instead (see the
    // vertex shader), so a dot is never cut by the skin it sits on and
    // dots at the silhouette overhang it whole.
    depthTest: false,
    depthWrite: false,
  });
  material.userData.dotLook = true;
  return material;
}

/** Turns placed dots into a drawable cloud riding the same skeleton. */
function createDotCloud(data: DotCloudData, uniforms: DotUniforms): Mesh {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute(
    "aCorner",
    new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2),
  );
  geometry.setAttribute(
    "position",
    new InstancedBufferAttribute(data.anchors, 3),
  );
  geometry.setAttribute(
    "normal",
    new InstancedBufferAttribute(data.normals, 3),
  );
  if (data.skinIndex && data.skinWeight) {
    geometry.setAttribute(
      "skinIndex",
      new InstancedBufferAttribute(data.skinIndex, 4),
    );
    geometry.setAttribute(
      "skinWeight",
      new InstancedBufferAttribute(data.skinWeight, 4),
    );
  }
  // Fully open until the crevice bake lands.
  geometry.setAttribute(
    "aOcclusion",
    new InstancedBufferAttribute(new Float32Array(data.count).fill(1), 1),
  );
  geometry.setAttribute(
    "aHighlightFrom",
    new InstancedBufferAttribute(new Float32Array(data.count), 1),
  );
  geometry.setAttribute(
    "aHighlightTo",
    new InstancedBufferAttribute(new Float32Array(data.count), 1),
  );
  geometry.setAttribute(
    "aSpread",
    new InstancedBufferAttribute(data.spread, 1),
  );
  geometry.instanceCount = data.count;

  const material = createDotCloudMaterial(uniforms, data.referenceToMeshScale);
  const source = data.source as SkinnedMesh;
  let dots: Mesh;
  if (source.isSkinnedMesh && data.skinIndex) {
    const skinnedDots = new SkinnedMesh(geometry, material);
    skinnedDots.bindMode = source.bindMode;
    skinnedDots.bind(source.skeleton, source.bindMatrix);
    dots = skinnedDots;
  } else {
    dots = new Mesh(geometry, material);
  }
  dots.name = `${source.name}-dots`;
  dots.userData.isDotCloud = true;
  // The anchors aren't where the quads end up, so bounds would be wrong.
  dots.frustumCulled = false;
  // Draw after everything else (e.g. the floor's contact shadow).
  dots.renderOrder = 10;
  // Same place in the hierarchy and same transform as the body mesh, so
  // the skinning math is identical.
  dots.position.copy(source.position);
  dots.quaternion.copy(source.quaternion);
  dots.scale.copy(source.scale);
  source.parent?.add(dots);
  return dots;
}

// ---------------------------------------------------------------------
// Organ image overlays. A flat picture (a THREE.Sprite, so it always
// faces the camera) floating over the model. It is pinned to the center
// of the selected region and sized in meters -- see OrganImage above for
// every tunable.
//
// The center is found every frame from a sample of the region's own
// vertices, run through the skeleton (so it follows every pose), and
// either averaged ("mean") or taken as the middle of their bounding box
// ("bounds"). The image is never mapped onto the skin, and it is drawn
// without a depth test, so nothing on the body can cut it.
// ---------------------------------------------------------------------
interface OrganOverlay {
  region: string;
  cfg: OrganImage;
  sprite: Sprite;
  material: SpriteMaterial;
  texture: Texture;
  // The image file's own width / height.
  aspect: number;
  // The region's points tracked each frame to find its center.
  samples: { mesh: Mesh; index: number }[];
  // 0..1 fade amount (eased toward 1 for the active region, 0 otherwise).
  fade: number;
  // TV-glitch entrance (see ORGAN_IMAGE_GLITCH): whether this image was
  // the one being shown last frame, seconds since it started showing, and
  // the two values its shader reads -- strength (1 -> 0) and the current
  // shuffle of the strips.
  showing: boolean;
  glitchAge: number;
  glitch: { value: number };
  glitchSeed: { value: number };
}

const _sample = new Vector3();
const _sum = new Vector3();
const _min = new Vector3();
const _max = new Vector3();
const _center = new Vector3();
const _right = new Vector3();
const _up = new Vector3();
const _back = new Vector3();

/** An even spread of up to `maxSamples` vertices across the region's meshes. */
function pickRegionSamples(meshes: Mesh[], maxSamples: number) {
  let total = 0;
  for (const mesh of meshes) total += mesh.geometry.attributes.position.count;
  const stride = Math.max(1, Math.ceil(total / maxSamples));
  const samples: { mesh: Mesh; index: number }[] = [];
  let counter = 0;
  for (const mesh of meshes) {
    const count = mesh.geometry.attributes.position.count;
    for (let i = 0; i < count; i++, counter++) {
      if (counter % stride === 0) samples.push({ mesh, index: i });
    }
  }
  return samples;
}

/**
 * The region's center in world space, right now (skinning included).
 * Needs every world matrix to be up to date, so call it after the scene's
 * updateMatrixWorld.
 */
function computeRegionCenter(
  samples: OrganOverlay["samples"],
  mode: "mean" | "bounds",
  target: Vector3,
): boolean {
  if (samples.length === 0) return false;
  _sum.set(0, 0, 0);
  _min.set(Infinity, Infinity, Infinity);
  _max.set(-Infinity, -Infinity, -Infinity);
  for (const { mesh, index } of samples) {
    _sample.fromBufferAttribute(mesh.geometry.attributes.position, index);
    const skinned = mesh as SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton)
      skinned.applyBoneTransform(index, _sample);
    _sample.applyMatrix4(mesh.matrixWorld);
    _sum.add(_sample);
    _min.min(_sample);
    _max.max(_sample);
  }
  if (mode === "bounds") target.copy(_min).add(_max).multiplyScalar(0.5);
  else target.copy(_sum).divideScalar(samples.length);
  return true;
}

// ---------------------------------------------------------------------
// The soft shadow on the floor under the feet: the whole scene seen from
// below, blurred, drawn on a plane at floor level. Same look as drei's
// <ContactShadows>, which this replaces -- that one re-rendered the scene
// every single frame, while this only does when asked: PosableModel calls
// render() when the body's pose has actually changed.
// ---------------------------------------------------------------------
const GROUND_SHADOW_RESOLUTION = 512;

interface GroundShadowHandle {
  render: (gl: WebGLRenderer, scene: Scene) => void;
}

function GroundShadow({
  ref,
  position,
  opacity,
  scale,
  blur,
  far,
}: {
  ref: Ref<GroundShadowHandle>;
  position: Vector3Tuple;
  // How dark the shadow is, 0..1.
  opacity: number;
  // Side of the square floor area it covers, in meters.
  scale: number;
  // How soft it is.
  blur: number;
  // How high above the floor things still cast it, in meters.
  far: number;
}) {
  const groupRef = useRef<Group>(null);
  const shadowCamera = useRef<OrthographicCamera>(null);
  const [parts] = useState(() => {
    const renderTarget = new WebGLRenderTarget(
      GROUND_SHADOW_RESOLUTION,
      GROUND_SHADOW_RESOLUTION,
    );
    const renderTargetBlur = new WebGLRenderTarget(
      GROUND_SHADOW_RESOLUTION,
      GROUND_SHADOW_RESOLUTION,
    );
    renderTargetBlur.texture.generateMipmaps =
      renderTarget.texture.generateMipmaps = false;
    const planeGeometry = new PlaneGeometry(scale, scale).rotateX(Math.PI / 2);
    const blurPlane = new Mesh(planeGeometry);
    const depthMaterial = new MeshDepthMaterial();
    depthMaterial.depthTest = depthMaterial.depthWrite = false;
    depthMaterial.onBeforeCompile = (shader) => {
      shader.uniforms = {
        ...shader.uniforms,
        ucolor: { value: new Color("#000000") },
      };
      shader.fragmentShader = shader.fragmentShader.replace(
        `void main() {`,
        `uniform vec3 ucolor;
           void main() {
          `,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "vec4( vec3( 1.0 - fragCoordZ ), opacity );",
        // Colorize the shadow, multiply by the falloff so that the center
        // can remain darker.
        "vec4( ucolor * fragCoordZ * 2.0, ( 1.0 - fragCoordZ ) * 1.0 );",
      );
    };
    const horizontalBlurMaterial = new ShaderMaterial(HorizontalBlurShader);
    const verticalBlurMaterial = new ShaderMaterial(VerticalBlurShader);
    verticalBlurMaterial.depthTest = horizontalBlurMaterial.depthTest = false;
    return {
      renderTarget,
      renderTargetBlur,
      planeGeometry,
      blurPlane,
      depthMaterial,
      horizontalBlurMaterial,
      verticalBlurMaterial,
    };
  });

  useImperativeHandle(
    ref,
    () => ({
      render: (gl, scene) => {
        const group = groupRef.current;
        const camera = shadowCamera.current;
        if (!group || !camera) return;
        const {
          renderTarget,
          renderTargetBlur,
          blurPlane,
          depthMaterial,
          horizontalBlurMaterial,
          verticalBlurMaterial,
        } = parts;
        const blurShadows = (amount: number) => {
          blurPlane.visible = true;
          blurPlane.material = horizontalBlurMaterial;
          horizontalBlurMaterial.uniforms.tDiffuse.value = renderTarget.texture;
          horizontalBlurMaterial.uniforms.h.value = (amount * 1) / 256;
          gl.setRenderTarget(renderTargetBlur);
          gl.render(blurPlane, camera);
          blurPlane.material = verticalBlurMaterial;
          verticalBlurMaterial.uniforms.tDiffuse.value =
            renderTargetBlur.texture;
          verticalBlurMaterial.uniforms.v.value = (amount * 1) / 256;
          gl.setRenderTarget(renderTarget);
          gl.render(blurPlane, camera);
          blurPlane.visible = false;
        };

        const initialBackground = scene.background;
        const initialOverrideMaterial = scene.overrideMaterial;
        group.visible = false;
        scene.background = null;
        scene.overrideMaterial = depthMaterial;
        gl.setRenderTarget(renderTarget);
        gl.render(scene, camera);
        blurShadows(blur);
        blurShadows(blur * 0.4);
        gl.setRenderTarget(null);
        group.visible = true;
        scene.overrideMaterial = initialOverrideMaterial;
        scene.background = initialBackground;
      },
    }),
    [parts, blur],
  );

  useEffect(
    () => () => {
      parts.renderTarget.dispose();
      parts.renderTargetBlur.dispose();
      parts.planeGeometry.dispose();
      parts.depthMaterial.dispose();
      parts.horizontalBlurMaterial.dispose();
      parts.verticalBlurMaterial.dispose();
    },
    [parts],
  );

  return (
    <group ref={groupRef} rotation-x={Math.PI / 2} position={position}>
      <mesh
        geometry={parts.planeGeometry}
        scale={[1, -1, 1]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <meshBasicMaterial
          transparent
          map={parts.renderTarget.texture}
          opacity={opacity}
          depthWrite={false}
        />
      </mesh>
      <orthographicCamera
        ref={shadowCamera}
        args={[-scale / 2, scale / 2, scale / 2, -scale / 2, 0, far]}
      />
    </group>
  );
}

/**
 * Gets a model ready before it is shown: downloads it and prepares its
 * dots in the background (see prepareDots), so switching to it later is
 * instant. Draws nothing.
 */
function ModelPrewarm({ model }: { model: ModelConfig }) {
  const { scene } = useGLTF(model.path);
  useEffect(() => {
    prepareDots(scene, model);
  }, [scene, model]);
  return null;
}

/**
 * Rigged, posable model driven by view/button state. Looks up an
 * AnimationAction by name (via the model's poseActionNames, see MODELS) for
 * the active view and blends into it, holding as a still pose rather than
 * looping. If the GLB doesn't contain a clip with that name, it just
 * logs a warning and leaves the model in whatever pose it was already in
 * -- it won't crash.
 *
 * Every named pose's weight is driven independently, every frame, toward
 * 1 (if it's the current target) or 0 (otherwise) -- see the useFrame
 * loop below. This is deliberately NOT a single "from/to" pair: pairing
 * up just two actions per click is what caused the earlier "stuck
 * mid-transition" bug. Recomputing every action's weight independently
 * every frame means there's no "abandoned" state to get stuck in, no
 * matter how fast or in what order you click.
 *
 * The convergence itself is exponential decay toward the target weight,
 * which is inherently an ease-out curve. POSE_BLEND_SPEED controls how
 * slow/fast that taper is.
 *
 * The camera itself is untouched here; CameraRig keeps handling all
 * camera movement.
 */
function PosableModel({
  model,
  view,
  hideOrgans,
  groundShadow,
  onDotsPlaced,
}: {
  model: ModelConfig;
  view: ViewKey;
  // "Hide organs": no organ images; the selected region's dots change
  // color instead of fading out.
  hideOrgans: boolean;
  // The floor shadow, re-rendered from here whenever the pose changes.
  groundShadow: RefObject<GroundShadowHandle | null>;
  // Called once this model's dots are on screen.
  onDotsPlaced?: () => void;
}) {
  // Three.js's AnimationAction API (`.play()`, `.setEffectiveWeight()`,
  // etc.) is inherently mutation-based -- that's just how it works, not a
  // bug -- so this component opts out of the React Compiler's memoization,
  // which otherwise flags those mutations as unsafe.
  "use no memo";

  const groupRef = useRef<Group>(null);
  // Holds the organ image sprites. Separate from the model's group so the
  // images are NOT scaled by the model's scale: their size is in real
  // meters, and they are placed in world space.
  const overlayGroupRef = useRef<Group>(null);
  const {
    path: modelPath,
    poseActionNames,
    highlightRegionNames,
    organImages,
  } = model;
  const { scene, animations } = useGLTF(modelPath);
  const { actions, names } = useAnimations(animations, groupRef);
  // Name of whichever pose should currently be weighted toward 1. Every
  // OTHER named action is weighted toward 0. Read fresh each frame in
  // useFrame below -- this ref is the single source of truth for "which
  // pose are we in," nothing else needs to track transition state.
  const activeActionName = useRef<string | null>(null);

  // Per-dot 0..1 weight fields for every highlightable region, keyed by
  // the dot cloud's uuid then region name -- see dotClouds.ts. Computed
  // once per model (not per view change), since the fields only depend on
  // the model's own geometry.
  const highlightFieldsRef = useRef<Map<string, Record<string, Float32Array>>>(
    new Map(),
  );

  // Shared by every dot cloud's material (see createDotCloudMaterial) so
  // animating uBlend / uAOStrength / uReveal once in useFrame updates
  // every dot at once.
  const [dotUniforms] = useState(createDotUniforms);
  // Target for uAOStrength -- flipped to AO_STRENGTH when the bake lands.
  const aoTargetStrength = useRef(0);
  // Target for uReveal -- flipped to 1 once the dots have been placed.
  const revealTarget = useRef(0);
  // The dot clouds currently in the scene (hidden during the depth pass).
  const dotCloudsRef = useRef<Mesh[]>([]);
  // The organ image sprites currently in the scene.
  const overlaysRef = useRef<OrganOverlay[]>([]);
  // Regions whose image has actually loaded. Only those fade their dots;
  // a region without a (working) image changes color instead.
  const [imageRegions, setImageRegions] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Region of the current view, so dot clouds created mid-way start out
  // with the right fade, and so the matching image is the one shown.
  const activeRegionRef = useRef<string | null>(null);
  // The picture on screen is only redrawn when something in it changed
  // (see the render pass at the bottom). Anything that changes what is
  // drawn outside of that pass's own checks sets this.
  const renderNeeded = useRef(true);
  const onDotsPlacedRef = useRef(onDotsPlaced);
  useEffect(() => {
    onDotsPlacedRef.current = onDotsPlaced;
  });
  // Coming back to the tab, or the browser handing back a lost graphics
  // context: draw again.
  const gl = useThree((state) => state.gl);
  useEffect(() => {
    const redraw = () => {
      renderNeeded.current = true;
    };
    const canvas = gl.domElement;
    document.addEventListener("visibilitychange", redraw);
    canvas.addEventListener("webglcontextrestored", redraw);
    return () => {
      document.removeEventListener("visibilitychange", redraw);
      canvas.removeEventListener("webglcontextrestored", redraw);
    };
  }, [gl]);

  // The body's depth, rendered every frame before the dots (see the
  // render pass at the bottom), which each dot checks to know whether the
  // body hides it.
  const [bodyDepthTarget] = useState(
    () => new WebGLRenderTarget(1, 1, { depthTexture: new DepthTexture(1, 1) }),
  );
  const [drawingBufferSize] = useState(() => new Vector2());
  useEffect(() => {
    dotUniforms.uBodyDepth.value = bodyDepthTarget.depthTexture;
    return () => bodyDepthTarget.dispose();
  }, [bodyDepthTarget, dotUniforms]);

  // The key light's shadow map: the body's depth as seen from the key
  // light, rendered every frame (so it follows every pose). An orthographic
  // camera, since the key is a directional light, framed around the body.
  const [keyShadow] = useState(() => {
    const target = new WebGLRenderTarget(
      KEY_SHADOW_MAP_SIZE,
      KEY_SHADOW_MAP_SIZE,
      {
        depthTexture: new DepthTexture(
          KEY_SHADOW_MAP_SIZE,
          KEY_SHADOW_MAP_SIZE,
        ),
      },
    );
    const e = KEY_SHADOW_EXTENT;
    const distance = 10;
    const camera = new OrthographicCamera(
      -e,
      e,
      e,
      -e,
      distance - 3,
      distance + 3,
    );
    // Centered on the body (~1.6m tall, feet at the origin).
    const center = new Vector3(0, 0.85, 0);
    camera.position.copy(
      new Vector3(...KEY_LIGHT_POS)
        .normalize()
        .multiplyScalar(distance)
        .add(center),
    );
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
    return { target, camera };
  });
  useEffect(() => {
    const { target, camera } = keyShadow;
    dotUniforms.uKeyShadowMap.value = target.depthTexture;
    dotUniforms.uKeyShadowMatrix.value.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    dotUniforms.uKeyShadowDepthRange.value = camera.far - camera.near;
    return () => target.dispose();
  }, [keyShadow, dotUniforms]);

  // Makes the body itself invisible: every body mesh gets the depth-only
  // occluder material (see createOccluderMaterial), keeping the ORIGINAL
  // Blender slot name (e.g. "femaleheart") in its name. The dots are
  // added separately, once placed (next effect).
  //
  // A layout effect, not a plain one: it runs before the canvas draws its
  // next frame, so the GLB is never drawn with its own materials.
  useLayoutEffect(() => {
    for (const mesh of collectBodyMeshes(scene)) {
      const { geometry } = mesh;
      const regionName = getRegionName(mesh);

      // Re-running on the same cached scene (StrictMode, hot reload,
      // remount): free the material(s) a previous run created, and undo
      // what older versions of this effect added to the geometry. The
      // GLB's own original materials are left alone.
      const previous = mesh.material;
      for (const old of Array.isArray(previous) ? previous : [previous]) {
        if (old?.userData.dotLook) old.dispose();
      }
      geometry.clearGroups();
      geometry.deleteAttribute("aHighlightFrom");
      geometry.deleteAttribute("aHighlightTo");
      geometry.deleteAttribute("aOcclusion");

      mesh.material = createOccluderMaterial(regionName);
      // Nothing is lit with shadow maps any more (the dots compute their
      // own lighting), so the body neither casts nor receives them.
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    }
  }, [scene]);

  // Adds the dots to the scene and fades them in, then applies the
  // crevice darkening and fades that in too. Where they come from --
  // saved, shipped or computed, always off the main thread -- is
  // prepareDots' business. Cleaned up, with the dots removed again, if the
  // model unmounts (or React's dev StrictMode double-runs this effect);
  // the prepared data itself is kept for the next mount.
  useEffect(() => {
    const clouds: { dots: Mesh; data: DotCloudData }[] = [];
    let cancelled = false;
    const fields = highlightFieldsRef.current;

    revealTarget.current = 0;
    dotUniforms.uReveal.value = 0;
    aoTargetStrength.current = 0;
    dotUniforms.uAOStrength.value = 0;
    renderNeeded.current = true;

    const addDotClouds = (placed: DotCloudData[]) => {
      const activeRegion = activeRegionRef.current;
      for (const data of placed) {
        if (data.count === 0) continue;
        const dots = createDotCloud(data, dotUniforms);

        // The dots' highlight fields, starting on the current view's
        // region.
        fields.set(dots.uuid, data.fields);
        const current = activeRegion ? data.fields[activeRegion] : undefined;
        if (current) {
          for (const name of ["aHighlightFrom", "aHighlightTo"]) {
            const attr = dots.geometry.getAttribute(name) as BufferAttribute;
            (attr.array as Float32Array).set(current);
            attr.needsUpdate = true;
          }
        }
        clouds.push({ dots, data });
      }
      dotCloudsRef.current = clouds.map((cloud) => cloud.dots);
      revealTarget.current = 1;
      renderNeeded.current = true;
      onDotsPlacedRef.current?.();
    };

    const applyOcclusion = (openness: Map<Mesh, Float32Array>) => {
      for (const { dots, data } of clouds) {
        const values = openness.get(data.source);
        if (!values) continue;
        const attr = dots.geometry.getAttribute(
          "aOcclusion",
        ) as BufferAttribute;
        (attr.array as Float32Array).set(interpolateToDots(values, data));
        attr.needsUpdate = true;
      }
      aoTargetStrength.current = AO_STRENGTH;
      renderNeeded.current = true;
    };

    const prepared = prepareDots(scene, model);
    prepared.clouds
      .then((placed) => {
        if (cancelled) return null;
        addDotClouds(placed);
        return prepared.occlusion;
      })
      .then((openness) => {
        if (openness && !cancelled) applyOcclusion(openness);
      })
      .catch((error) => {
        console.error("PosableModel: placing the dots failed", error);
      });

    return () => {
      cancelled = true;
      for (const { dots } of clouds) {
        dots.removeFromParent();
        dots.geometry.dispose();
        (dots.material as Material).dispose();
        fields.delete(dots.uuid);
      }
      dotCloudsRef.current = [];
    };
  }, [scene, dotUniforms, model]);

  // Loads each organ's image and creates its floating sprite. A missing
  // image is silently skipped, so that region just stays blank. The
  // sprite starts invisible; useFrame below places it on the region's
  // center and fades it in when its region is the active one.
  useEffect(() => {
    const parent = overlayGroupRef.current;
    if (!parent) return;
    let cancelled = false;
    const created: OrganOverlay[] = [];
    const loader = new TextureLoader();
    const bodyMeshes = collectBodyMeshes(scene);

    for (const [region, sourceCfg] of Object.entries(organImages)) {
      const meshes = bodyMeshes.filter(
        (mesh) => getRegionName(mesh) === region,
      );
      // No slot with this name: only shown if it has a fixed `position`.
      if (meshes.length === 0 && !sourceCfg.position) continue;
      const samples = pickRegionSamples(meshes, ORGAN_CENTER_SAMPLES);

      loader.load(
        sourceCfg.src,
        (sourceTexture) => {
          if (cancelled) {
            sourceTexture.dispose();
            return;
          }
          sourceTexture.colorSpace = SRGBColorSpace;
          const image = sourceTexture.image as {
            width: number;
            height: number;
          };
          const aspect = image.width / image.height || 1;

          // One sprite, or two when the organ is mirrored: the second is
          // the same picture flipped left-right, on the other side of her.
          const copies = [{ cfg: sourceCfg, texture: sourceTexture }];
          if (sourceCfg.mirror) {
            const flipped = sourceTexture.clone();
            flipped.repeat.x = -1;
            flipped.offset.x = 1;
            flipped.needsUpdate = true;
            copies.push({ cfg: mirrorOrganImage(sourceCfg), texture: flipped });
          }
          for (const { cfg, texture } of copies) {
            const material = new SpriteMaterial({
              map: texture,
              transparent: true,
              opacity: 0,
              rotation: ((cfg.rotation ?? 0) * Math.PI) / 180,
              // Drawn over the model, never cut by it.
              depthTest: false,
              depthWrite: false,
              fog: false,
              toneMapped: false,
            });
            // The image's own shader, with two small changes where it reads
            // the picture: strips of it are shifted sideways while the glitch
            // runs, and (in black & white mode) its color is replaced with
            // its brightness.
            const blackAndWhite =
              cfg.blackAndWhite ?? ORGAN_IMAGE_BLACK_AND_WHITE;
            // Recolor: the hue (0..1) every pixel is moved to, if any.
            const recolor =
              cfg.color !== undefined ? cfg.color : ORGAN_IMAGE_COLOR;
            // Fill mode: the one flat color (linear RGB) every pixel gets.
            const fill =
              recolor && !blackAndWhite && ORGAN_IMAGE_COLOR_FILL_MODE
                ? new Color(recolor)
                : null;
            const recolorHue =
              recolor && !blackAndWhite && !fill
                ? new Color(recolor).getHSL({ h: 0, s: 0, l: 0 }).h
                : null;
            const glitch = { value: 0 };
            const glitchSeed = { value: 0 };
            material.onBeforeCompile = (shader) => {
              shader.uniforms.uGlitch = glitch;
              shader.uniforms.uGlitchSeed = glitchSeed;
              shader.fragmentShader =
                "uniform float uGlitch;\nuniform float uGlitchSeed;\n" +
                shader.fragmentShader.replace(
                  "#include <map_fragment>",
                  `
                  vec2 glitchUv = vMapUv;
                  if ( uGlitch > 0.0 ) {
                    float band = floor( glitchUv.y * ${ORGAN_IMAGE_GLITCH_BANDS.toFixed(1)} );
                    float jump = fract( sin( band * 12.9898 + uGlitchSeed * 78.233 ) * 43758.5453 );
                    // About half the strips jump each shuffle; the rest stay put.
                    float moves = step( 0.5, fract( jump * 7.31 ) );
                    glitchUv.x += ( jump - 0.5 ) * 2.0 * moves * uGlitch * ${ORGAN_IMAGE_GLITCH_SHIFT.toFixed(4)};
                  }
                  vec4 sampledDiffuseColor = texture2D( map, glitchUv );
                  // A strip pushed past the picture's edge shows nothing there.
                  sampledDiffuseColor.a *= step( 0.0, glitchUv.x ) * step( glitchUv.x, 1.0 );
                  diffuseColor *= sampledDiffuseColor;
                  ${
                    blackAndWhite
                      ? "diffuseColor.rgb = vec3( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );"
                      : ""
                  }
                  ${
                    fill
                      ? `diffuseColor.rgb = vec3( ${fill.r.toFixed(5)}, ${fill.g.toFixed(5)}, ${fill.b.toFixed(5)} );`
                      : ""
                  }
                  ${
                    recolorHue === null
                      ? ""
                      : `{
                    // The pixel's own richness and brightness (HSV), with the
                    // new hue: back to RGB.
                    float hi = max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) );
                    float lo = min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) );
                    float richness = clamp( ( hi - lo ) / max( hi, 1e-5 ) * ${ORGAN_IMAGE_COLOR_SATURATION.toFixed(4)}, 0.0, 1.0 );
                    float brightness = clamp( hi * ${ORGAN_IMAGE_COLOR_BRIGHTNESS.toFixed(4)}, 0.0, 1.0 );
                    vec3 pure = clamp( abs( fract( ${recolorHue.toFixed(5)} + vec3( 0.0, 2.0 / 3.0, 1.0 / 3.0 ) ) * 6.0 - 3.0 ) - 1.0, 0.0, 1.0 );
                    diffuseColor.rgb = brightness * mix( vec3( 1.0 ), pure, richness );
                  }`
                  }`,
                );
            };
            // Its own shader program, not shared with any other sprite.
            material.customProgramCacheKey = () =>
              `organ-image-${blackAndWhite ? "bw" : "color"}-${fill ? fill.getHexString() : "nofill"}-${recolorHue}-${ORGAN_IMAGE_COLOR_SATURATION}-${ORGAN_IMAGE_COLOR_BRIGHTNESS}-${ORGAN_IMAGE_GLITCH_BANDS}-${ORGAN_IMAGE_GLITCH_SHIFT}`;
            const sprite = new Sprite(material);
            sprite.name = `${region}-organ-image`;
            // The sprite always faces the camera. Its size is set every
            // frame (see the render pass), from the image knobs.
            // Which point of the image sits on the region's center.
            const [anchorX, anchorY] = cfg.anchor ?? [0.5, 0.5];
            sprite.center.set(anchorX, anchorY);
            sprite.frustumCulled = false;
            // After the dots (10).
            sprite.renderOrder = 20;
            sprite.visible = false;
            parent.add(sprite);

            created.push({
              region,
              cfg,
              sprite,
              material,
              texture,
              aspect,
              samples,
              fade: 0,
              showing: false,
              glitchAge: 0,
              glitch,
              glitchSeed,
            });
            overlaysRef.current = [...created];
            setImageRegions((regions) => new Set(regions).add(region));
          }
        },
        undefined,
        () => {
          /* image missing -> leave this region blank, no error */
        },
      );
    }

    return () => {
      cancelled = true;
      for (const overlay of created) {
        overlay.sprite.removeFromParent();
        overlay.material.dispose();
        overlay.texture.dispose();
      }
      overlaysRef.current = [];
    };
  }, [scene, organImages]);

  // Button click (or initial mount) -- just record which pose SHOULD be
  // active. All the actual weight blending happens continuously in
  // useFrame below, driven off this ref, so this effect does no direct
  // animation work itself.
  useEffect(() => {
    const targetName = poseActionNames[view];
    if (targetName && !actions[targetName]) {
      console.warn(
        `PosableModel: no action named "${targetName}" found in ${modelPath}. ` +
          `Available actions: ${names.length ? names.join(", ") : "(none)"}`,
      );
    }
    activeActionName.current = targetName;
  }, [view, actions, names, modelPath, poseActionNames]);

  // Re-target the dot fade toward whichever region matches the active
  // view: that region's dots fade out while the previous region's fade
  // back in, at the same time. Rather than snapping instantly, this
  // freezes wherever the PREVIOUS blend had actually gotten to (in case a
  // rapid click interrupted an in-progress fade) as the new starting
  // point, then lets useFrame below ease uBlend from 0 back to 1.
  useEffect(() => {
    const activeRegion = highlightRegionNames[view];
    activeRegionRef.current = activeRegion;
    const fieldsByMesh = highlightFieldsRef.current;
    const blendSoFar = dotUniforms.uBlend.value;

    // Same freeze for "fade or color": the new region fades its dots only
    // if its image is going to show. With no region (Full Body) nothing is
    // faded TO, so the mode just stays put.
    const modeSoFar =
      dotUniforms.uImageModeFrom.value +
      (dotUniforms.uImageModeTo.value - dotUniforms.uImageModeFrom.value) *
        blendSoFar;
    dotUniforms.uImageModeFrom.value = modeSoFar;
    dotUniforms.uImageModeTo.value = !activeRegion
      ? modeSoFar
      : !hideOrgans && imageRegions.has(activeRegion)
        ? 1
        : 0;
    // And for the color the dots turn: what was being shown is now what
    // is being left.
    if (blendSoFar >= 0.5)
      dotUniforms.uHighlightColorFrom.value.copy(
        dotUniforms.uHighlightColorTo.value,
      );
    dotUniforms.uHighlightColorTo.value.set(
      VIEW_HIGHLIGHT_COLORS[view] ?? HIGHLIGHT_COLOR,
    );

    // The region whose dots change. Normally the active one; with the
    // images hidden, a region listed in HIDE_ORGANS_DOT_REGION colors the
    // region it borrows instead.
    const dotRegion =
      hideOrgans && activeRegion
        ? (HIDE_ORGANS_DOT_REGION[activeRegion] ?? activeRegion)
        : activeRegion;

    let warnedMissingRegion = false;

    scene.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;

      const fromAttr = mesh.geometry.getAttribute("aHighlightFrom") as
        | BufferAttribute
        | undefined;
      const toAttr = mesh.geometry.getAttribute("aHighlightTo") as
        | BufferAttribute
        | undefined;
      if (!fromAttr || !toAttr) return;

      const fromArr = fromAttr.array as Float32Array;
      const toArr = toAttr.array as Float32Array;
      for (let i = 0; i < fromArr.length; i++) {
        fromArr[i] = fromArr[i] + (toArr[i] - fromArr[i]) * blendSoFar;
      }
      fromAttr.needsUpdate = true;

      const fields = fieldsByMesh.get(mesh.uuid);
      const target = dotRegion ? fields?.[dotRegion] : undefined;

      if (dotRegion && !target && !warnedMissingRegion) {
        warnedMissingRegion = true;
        console.warn(
          `PosableModel: no material slot named "${dotRegion}" found in ${modelPath}.`,
        );
      }

      if (target) {
        toArr.set(target);
      } else {
        toArr.fill(0);
      }
      toAttr.needsUpdate = true;
    });

    dotUniforms.uBlend.value = 0;
    renderNeeded.current = true;
  }, [
    view,
    scene,
    modelPath,
    dotUniforms,
    highlightRegionNames,
    hideOrgans,
    imageRegions,
  ]);

  useFrame((_state, delta) => {
    const activeName = activeActionName.current;
    const k = 1 - Math.exp(-delta * POSE_BLEND_SPEED);

    for (const name of names) {
      const action = actions[name];
      if (!action) continue;

      const isTarget = name === activeName;
      const targetWeight = isTarget ? 1 : 0;

      // Make sure a newly-targeted pose is actually playing -- weight
      // alone does nothing if the action was never started (or was fully
      // stopped after a previous fade-out).
      if (isTarget && !action.isRunning()) {
        action.reset();
        action.setLoop(LoopOnce, 1);
        action.clampWhenFinished = true;
        action.enabled = true;
        action.play();
      }

      const current = action.getEffectiveWeight();
      // Skip the work entirely once an inactive pose has fully settled at
      // 0 -- otherwise every idle pose keeps computing a no-op every
      // frame forever.
      if (!isTarget && current <= 0.0001 && !action.isRunning()) continue;

      // (Deliberately left to creep toward 1 on its own, with no "close
      // enough" shortcut: three.js blends a pose slightly differently at
      // exactly 1 than just below it, so forcing it there would shift the
      // body by a hair. The weight stops changing by itself after about
      // 15 seconds, and the picture stops being redrawn then.)
      const next = current + (targetWeight - current) * k;
      action.setEffectiveWeight(next);

      // Fully faded out -- stop it so the mixer isn't still evaluating a
      // zero-weight action every frame, and so it's cleanly `!isRunning()`
      // next time it's picked as a target again.
      if (!isTarget && next <= 0.0001) {
        action.setEffectiveWeight(0);
        action.stop();
      }
    }

    // Ease the dot-fade blend scalar from 0 toward 1 every frame.
    // Updating this one uniform is all it takes to fade every dot at
    // once, since they all share the same uniforms object (see
    // dotUniforms / createDotCloudMaterial).
    const hk = 1 - Math.exp(-delta * HIGHLIGHT_FADE_SPEED);
    if (easeToward(dotUniforms.uBlend, 1, hk)) renderNeeded.current = true;

    // Same easing for the crevice darkening, from 0 up to AO_STRENGTH
    // once the bake has landed (see aoTargetStrength)...
    const ak = 1 - Math.exp(-delta * AO_FADE_SPEED);
    if (easeToward(dotUniforms.uAOStrength, aoTargetStrength.current, ak))
      renderNeeded.current = true;

    // ...and for the dots fading in once they've been placed.
    const rk = 1 - Math.exp(-delta * DOT_REVEAL_SPEED);
    if (easeToward(dotUniforms.uReveal, revealTarget.current, rk))
      renderNeeded.current = true;
  });

  // Renders the frame. Priority 1 takes over R3F's own render call, and
  // also guarantees this runs AFTER every other useFrame this frame -- in
  // particular the animation mixer and the camera rig -- so the body depth
  // below always matches the exact pose and camera the dots are drawn
  // with (no one-frame lag during pose changes). For the same reason the
  // organ images are placed here, once the pose and camera are final.
  //
  // Depth passes, each only when its picture would actually change:
  // - the key light's shadow map and the floor shadow: when the body
  //   moves (pose);
  // - the body depth from the camera: when the body or the camera moves,
  //   or the canvas is resized.
  // Then the whole scene to the screen -- again only if something in it
  // changed: the pose, the camera, the canvas size, a fade or the glitch
  // still running, new dots or images. Once everything has settled
  // nothing is drawn at all and the canvas simply keeps showing its last
  // picture, so a still model costs the graphics card nothing.
  //
  // "Moved" is checked exactly: every node's world matrix (bones included)
  // and the camera's matrices are compared with the last pass's copy.
  const [passState] = useState(() => ({
    pose: [] as number[],
    // 64-bit like the matrices themselves: a 32-bit copy never compares
    // equal to them, which made the camera look like it moved every frame.
    view: new Float64Array(32),
    hasShadow: false,
    hasBodyDepth: false,
    hasGroundShadow: false,
    // Which region the organ images last saw as selected, and how long
    // (seconds) it has been selected for -- see ORGAN_IMAGE_SHOW_DELAY.
    imageRegion: null as string | null,
    imageRegionAge: 0,
  }));
  useFrame((state, delta) => {
    const { camera } = state;

    gl.getDrawingBufferSize(drawingBufferSize);
    let resized = false;
    if (
      bodyDepthTarget.width !== drawingBufferSize.x ||
      bodyDepthTarget.height !== drawingBufferSize.y
    ) {
      bodyDepthTarget.setSize(drawingBufferSize.x, drawingBufferSize.y);
      resized = true;
    }
    dotUniforms.uResolution.value.copy(drawingBufferSize);
    const perspective = camera as PerspectiveCamera;
    dotUniforms.uCameraNear.value = perspective.near;
    dotUniforms.uCameraFar.value = perspective.far;

    // Has the body moved since the last depth pass?
    scene.updateMatrixWorld();
    const pose = passState.pose;
    let poseChanged = false;
    let n = 0;
    scene.traverse((object) => {
      if (object.userData.isDotCloud) return;
      const elements = object.matrixWorld.elements;
      for (let k = 0; k < 16; k++, n++) {
        if (pose[n] !== elements[k]) {
          pose[n] = elements[k];
          poseChanged = true;
        }
      }
    });
    if (pose.length !== n) {
      pose.length = n;
      poseChanged = true;
    }

    // Has the camera moved?
    camera.updateMatrixWorld();
    const view = passState.view;
    let viewChanged = false;
    for (let k = 0; k < 16; k++) {
      const world = camera.matrixWorld.elements[k];
      const projection = camera.projectionMatrix.elements[k];
      if (view[k] !== world || view[16 + k] !== projection) {
        view[k] = world;
        view[16 + k] = projection;
        viewChanged = true;
      }
    }

    const renderShadow = poseChanged || !passState.hasShadow;
    const renderBodyDepth =
      poseChanged || viewChanged || resized || !passState.hasBodyDepth;
    const ground = groundShadow.current;
    const renderGround =
      !!ground && (poseChanged || !passState.hasGroundShadow);
    let dirty =
      renderNeeded.current ||
      poseChanged ||
      viewChanged ||
      resized ||
      renderShadow ||
      renderBodyDepth ||
      renderGround;
    if (renderShadow || renderBodyDepth || renderGround) {
      const clouds = dotCloudsRef.current;
      for (const dots of clouds) dots.visible = false;
      const previousTarget = gl.getRenderTarget();
      if (renderBodyDepth) {
        gl.setRenderTarget(bodyDepthTarget);
        gl.render(scene, camera);
        passState.hasBodyDepth = true;
      }
      if (renderShadow) {
        gl.setRenderTarget(keyShadow.target);
        gl.render(scene, keyShadow.camera);
        passState.hasShadow = true;
      }
      if (renderGround && ground) {
        ground.render(gl, state.scene);
        passState.hasGroundShadow = true;
      }
      gl.setRenderTarget(previousTarget);
      for (const dots of clouds) dots.visible = true;
    }

    // Organ images: fade the active region's in and every other one out,
    // and pin each visible one to its region's current center. The
    // sprites live outside the GLB scene, so the depth passes above never
    // see them.
    const ok = 1 - Math.exp(-delta * ORGAN_IMAGE_FADE_SPEED);
    camera.matrixWorld.extractBasis(_right, _up, _back);
    const windowWidth = window.innerWidth;
    const screenSize: ScreenSize =
      windowWidth < ORGAN_IMAGE_TABLET_FROM
        ? "mobile"
        : windowWidth < ORGAN_IMAGE_DESKTOP_FROM
          ? "tablet"
          : "desktop";
    const responsiveScale = ORGAN_IMAGE_RESPONSIVE_SCALE[screenSize];
    // Canvas height in meters, per meter of distance from the camera.
    const viewHeightPerDistance =
      (2 * Math.tan((perspective.fov * Math.PI) / 360)) /
      (perspective.zoom || 1);
    if (passState.imageRegion !== activeRegionRef.current) {
      passState.imageRegion = activeRegionRef.current;
      passState.imageRegionAge = 0;
    } else {
      passState.imageRegionAge += delta;
    }
    const imageReady = passState.imageRegionAge >= ORGAN_IMAGE_SHOW_DELAY;
    for (const overlay of overlaysRef.current) {
      const target =
        !hideOrgans && imageReady && overlay.region === activeRegionRef.current
          ? 1
          : 0;
      const previousFade = overlay.fade;
      const previousGlitch = overlay.glitch.value;
      overlay.fade += (target - overlay.fade) * ok;
      if (Math.abs(target - overlay.fade) < SETTLE_EPSILON)
        overlay.fade = target;
      // The glitch starts over each time this image starts to show, and
      // eases out (strong at first, settling at the end).
      if (target === 1 && !overlay.showing) overlay.glitchAge = 0;
      overlay.showing = target === 1;
      overlay.glitchAge += delta;
      const settle = Math.max(
        0,
        1 - overlay.glitchAge / ORGAN_IMAGE_GLITCH_DURATION,
      );
      overlay.glitch.value =
        ORGAN_IMAGE_GLITCH && target === 1 ? settle * settle : 0;
      overlay.glitchSeed.value = Math.floor(
        overlay.glitchAge * ORGAN_IMAGE_GLITCH_RATE,
      );
      if (
        overlay.fade !== previousFade ||
        overlay.glitch.value !== previousGlitch ||
        overlay.glitch.value > 0
      ) {
        dirty = true;
      }
      const show = overlay.fade > 0.003;
      overlay.sprite.visible = show;
      if (!show) continue;

      let fixedPosition = false;
      // This screen size's values, where the organ lists any.
      const placement = {
        ...overlay.cfg,
        ...overlay.cfg.responsive?.[screenSize],
      };

      overlay.material.opacity = Math.min(
        1,
        Math.max(
          0,
          overlay.fade * (placement.opacity ?? 1) * ORGAN_IMAGE_OPACITY,
        ),
      );
      const usePosition =
        overlay.cfg.pinTo === "position" && !!overlay.cfg.position;
      if (
        usePosition ||
        !computeRegionCenter(
          overlay.samples,
          overlay.cfg.center ?? "mean",
          _center,
        )
      ) {
        // No slot on the model: the fixed position instead (the
        // modelOffset below already holds the nudge, so start from it bare).
        if (!overlay.cfg.position) {
          overlay.sprite.visible = false;
          continue;
        }
        _center.fromArray(overlay.cfg.position);
        fixedPosition = true;
      }
      // modelOffset: meters along the model's own axes (she stands
      // unrotated in the world, so those are the world's axes too).
      // (A fixed position is the final spot: modelOffset is only for
      // correcting a slot's center.)
      const [modelX, modelY, modelZ = 0] = fixedPosition
        ? [0, 0, 0]
        : (placement.modelOffset ?? [0, 0]);
      _center.x += modelX;
      _center.y += modelY;
      _center.z += modelZ;
      // Size: the organ's own width x the knobs, then shrunk if needed to
      // fit the canvas at the distance it is seen from.
      let scale = ORGAN_IMAGE_SCALE * responsiveScale * (placement.scale ?? 1);
      const width = placement.width * scale;
      const height =
        (placement.height ?? placement.width / overlay.aspect) * scale;
      const distance = -_sample.copy(_center).sub(camera.position).dot(_back);
      let fit = 1;
      if (distance > 0) {
        const viewHeight = distance * viewHeightPerDistance;
        const viewWidth = viewHeight * perspective.aspect;
        fit = Math.min(
          1,
          (ORGAN_IMAGE_MAX_SCREEN_FRACTION * viewWidth) / width,
          (ORGAN_IMAGE_MAX_SCREEN_FRACTION * viewHeight) / height,
        );
      }
      scale *= fit;
      overlay.sprite.scale.set(width * fit, height * fit, 1);
      // offset: meters along the screen's right / up directions, so "up
      // 0.05" always moves the picture up on screen.
      const [offsetX, offsetY] = placement.offset ?? [0, 0];
      overlay.sprite.position
        .copy(_center)
        .addScaledVector(_right, offsetX * scale)
        .addScaledVector(_up, offsetY * scale);
    }

    if (dirty) gl.render(state.scene, camera);
    renderNeeded.current = false;
  }, 1);

  return (
    <>
      <group ref={groupRef} scale={model.scale}>
        <primitive object={scene} />
      </group>
      <group ref={overlayGroupRef} />
    </>
  );
}

// Dramatic studio lighting. Lit skin = small, faint dots; skin in shadow
// = big, solid dots -- so contrast here is what gives the body its shape.
//
// The KEY light (top-left, in front) does most of the work and is the
// only one that casts shadows: nose, chin, breasts and arms throw real
// shadows onto the body (see the key-light shadow pass in PosableModel).
// It's not a three.js light -- only the dots are lit, and they read it
// from their own uniforms (see createDotUniforms) -- so it's set up here
// instead of in the JSX. Positions are directions toward the light, from
// the body; only the direction matters.
const KEY_LIGHT_POS: Vector3Tuple = [-3, 4.5, 3];
const KEY_LIGHT_INTENSITY = 3.2;
// How dark the key light's shadows are: 0 = no shadows, 1 = the key light
// is fully blocked (only the fills and ambient reach the shadowed skin).
const KEY_SHADOW_STRENGTH = 0.9;
// Width of the shadows' soft edge, in meters on the rendered body.
const KEY_SHADOW_SOFTNESS = 0.012;
// Half-size (meters) of the square area around the body the shadow map
// covers, and its resolution. 1.3 holds the whole body with arms out,
// at ~1.3mm per texel.
const KEY_SHADOW_EXTENT = 1.3;
const KEY_SHADOW_MAP_SIZE = 2048;
// Anti-acne: each dot is tested a little off the skin (along its normal)
// and given a little depth slack, both in meters. Too small = speckled
// self-shadowing; too big = shadows detach from what casts them.
const KEY_SHADOW_NORMAL_OFFSET = 0.006;
const KEY_SHADOW_BIAS = 0.003;

// FILL: weak, from the right at about head height -- keeps the shadow
// side from going entirely flat, but stays well below the key.
const FILL_LIGHT_POS: Vector3Tuple = [4, 0.5, 2];
const FILL_LIGHT_INTENSITY = 0.35;
// RIM: from behind on the right, above -- a thin bright edge along the
// shoulders and the right side that separates them from the background.
const RIM_LIGHT_POS: Vector3Tuple = [3, 3, -4];
const RIM_LIGHT_INTENSITY = 1.0;

// Sky/ground ambient: the floor of how dark anything gets. Kept low (and
// the ground color darker) so the shadow side stays dramatic; raise it to
// flatten the whole look.
const HEMI_SKY_COLOR = "#ffffff";
const HEMI_GROUND_COLOR = "#a9a6a3";
const HEMI_INTENSITY = 0.5;

function CameraRig({ view }: { view: ViewKey }) {
  const target = useRef(new Vector3(...VIEWS.reset.target));
  const [goal] = useState(() => ({
    position: new Vector3(),
    target: new Vector3(),
  }));

  useFrame((state, dt) => {
    const { camera } = state;
    const k = 1 - Math.exp(-dt * 3.5);
    const settle = CAMERA_SETTLE_DISTANCE * CAMERA_SETTLE_DISTANCE;
    goal.position.fromArray(VIEWS[view].camPos);
    goal.target.fromArray(VIEWS[view].target);
    // Ease toward the view, and arrive exactly once close enough -- so
    // the camera comes to rest instead of creeping forever.
    camera.position.lerp(goal.position, k);
    if (camera.position.distanceToSquared(goal.position) < settle)
      camera.position.copy(goal.position);
    target.current.lerp(goal.target, k);
    if (target.current.distanceToSquared(goal.target) < settle)
      target.current.copy(goal.target);
    camera.lookAt(target.current);
  });

  return null;
}

interface ModelSceneProps {
  view: ViewKey;
  onViewChange: (view: ViewKey) => void;
  // Each body part's 0-100 score, keyed by the same ViewKey used for the
  // camera/pose buttons -- drives the small grade ring drawn next to each
  // button's label. Passed down from the page, which already owns this
  // data in healthDataByView.
  scores: Record<ViewKey, number>;
}

export default function ModelScene({
  view,
  onViewChange,
  scores,
}: ModelSceneProps) {
  // Which model is shown (the Female / Male toggle).
  const [modelKey, setModelKey] = useState<ModelKey>(DEFAULT_MODEL);
  const model = MODELS[modelKey];
  // The "Hide organs" switch: off = organ images, on = colored dots.
  const [hideOrgans, setHideOrgans] = useState(false);
  const groundShadow = useRef<GroundShadowHandle>(null);
  // The other model is fetched and prepared in the background once the
  // one on screen is showing, while the visitor is looking at it -- so
  // the Female / Male toggle switches without a wait. Skipped when the
  // browser asks to save data (it is then loaded on the switch instead).
  const [prewarmOthers, setPrewarmOthers] = useState(false);
  const prewarmScheduled = useRef(false);
  const handleDotsPlaced = useCallback(() => {
    if (prewarmScheduled.current) return;
    prewarmScheduled.current = true;
    const { connection } = navigator as Navigator & {
      connection?: { saveData?: boolean };
    };
    if (connection?.saveData) return;
    const start = () => setPrewarmOthers(true);
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(start, { timeout: 3000 });
    } else {
      setTimeout(start, 1500);
    }
  }, []);

  return (
    <div
      className="relative w-full h-[60vh] sm:h-[60vh] lg:h-dvh xl:w-[70vw]"
      style={{ background: PAGE_BACKGROUND }}
    >
      <Canvas
        // No three.js shadow maps: the key light's shadows are rendered by
        // PosableModel's own pass (and GroundShadow renders its own).
        // (Anti-aliasing stays on, the default: turning it off changed a
        // pixel of the picture here and there.)
        gl={{ alpha: true }}
        // R3F defaults to ACES tone mapping, which pulls pure white down to
        // a light grey -- the model could never match the white page. The
        // Khronos "Neutral" curve keeps whites white, so brightly lit skin
        // blends into the background. (R3F only sets tone mapping once at
        // creation, so overriding it here sticks.)
        onCreated={({ gl }) => {
          gl.toneMapping = NeutralToneMapping;
        }}
        camera={{ position: VIEWS.reset.camPos, fov: 40 }}
        className="h-full w-full"
      >
        <hemisphereLight
          args={[HEMI_SKY_COLOR, HEMI_GROUND_COLOR, HEMI_INTENSITY]}
        />
        {/* The key light lives in the dot shader (see KEY_LIGHT_POS). */}
        <directionalLight
          position={FILL_LIGHT_POS}
          intensity={FILL_LIGHT_INTENSITY}
        />
        <directionalLight
          position={RIM_LIGHT_POS}
          intensity={RIM_LIGHT_INTENSITY}
        />

        {/* Keyed by the model, so switching mounts the other one fresh
            (its own dots, poses, highlights and images) and cleans up the old. */}
        <PosableModel
          key={model.path}
          model={model}
          view={view}
          hideOrgans={hideOrgans}
          groundShadow={groundShadow}
          onDotsPlaced={handleDotsPlaced}
        />
        <CameraRig view={view} />
        {prewarmOthers &&
          (Object.keys(MODELS) as ModelKey[])
            .filter((key) => key !== modelKey)
            .map((key) => (
              <Suspense key={key} fallback={null}>
                <ModelPrewarm model={MODELS[key]} />
              </Suspense>
            ))}

        <GroundShadow
          ref={groundShadow}
          position={[0, 0.001, 0]}
          opacity={0.55}
          scale={10}
          blur={2.5}
          far={4}
        />
      </Canvas>

      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-[1000] flex flex-col items-end gap-2">
        {/* Female / Male model toggle. */}
        <div className={`flex items-center gap-1 rounded-full p-1 ${GLASS_CONTROL}`}>
          {(Object.keys(MODELS) as ModelKey[]).map((key) => (
            <button
              key={key}
              onClick={() => setModelKey(key)}
              aria-pressed={modelKey === key}
              className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                modelKey === key
                  ? GLASS_CONTROL_SELECTED
                  : "border border-transparent text-black/50 hover:text-black"
              }`}
            >
              {MODELS[key].label}
            </button>
          ))}
        </div>

        {/* "Hide organs" switch. */}
        {/* <button
          type="button"
          role="switch"
          aria-checked={hideOrgans}
          onClick={() => setHideOrgans((hidden) => !hidden)}
          className={`flex items-center gap-2 rounded-full py-1.5 pl-3 pr-1.5 text-sm font-medium text-black/70 transition-colors hover:text-black ${GLASS_CONTROL}`}
        >
          Hide organs
          <span
            className={`relative h-5 w-9 rounded-full inset-shadow-[0_1px_2px_rgba(15,23,42,0.12)] transition-colors ${
              hideOrgans ? "bg-[#24bd89]/85" : "bg-black/10"
            }`}
          >
            <span
              className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                hideOrgans ? "translate-x-4" : ""
              }`}
            />
          </span>
        </button> */}
      </div>

      <div className="absolute bottom-0 left-0 w-full h-[10vh] z-[999] pointer-events-none">
        <div className="w-full h-full bg-gradient-to-t from-[#f9f9f9] to-transparent" />
      </div>

      {/* The body-part menu. On phones and tablets it starts at the top,
          just under the "Patient One" title, and scrolls when the list is
          taller than the space (the bottom padding lets the last button
          scroll clear of the fade at the bottom). On desktop (lg) it is
          centered as before, and only scrolls if the window is too short
          to show the whole list. The scrollbar itself is hidden. */}
      <div className="absolute left-1 sm:left-2 top-14 bottom-0 lg:top-14 lg:bottom-12 flex flex-col items-start justify-start lg:justify-center-safe gap-1 sm:gap-1.5 px-2 sm:px-4 pt-1 pb-[10vh] lg:py-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(Object.keys(VIEWS) as ViewKey[]).map((key) => {
          // Each button is bordered in its body part's grade color (the
          // same color as the ring inside it). See glass.ts.
          const tint =
            ORGAN_BUTTON_TINT[
              BUTTON_GRADE_RING_CONFIG[getGradeLetter(scores[key])].color
            ];
          const active = view === key;
          return (
            <button
              key={key}
              onClick={() => onViewChange(key)}
              aria-pressed={active}
              className={`flex shrink-0 items-center gap-1.5 sm:gap-2 rounded-full pl-1 pr-3 py-1.5 text-sm sm:pl-1 sm:pr-3 sm:py-1 sm:text-sm font-medium transition-colors ${ORGAN_BUTTON} ${
                active ? tint.active : tint.idle
              }`}
            >
              <ButtonGradeRing score={scores[key]} />
              {VIEWS[key].label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// The model shown first starts downloading right away, together with its
// shipped dot file unless this browser already has the dots saved, and
// the background worker its dots are built in starts up meanwhile. The
// other model follows in the background once this one is on screen (see
// ModelPrewarm).
useGLTF.preload(MODELS[DEFAULT_MODEL].path);
if (typeof window !== "undefined") {
  warmUpDotWorker();
  const firstModel = MODELS[DEFAULT_MODEL].path;
  void hasDotBake(firstModel).then((saved) => {
    if (!saved) void preloadDotBakeFile(firstModel);
  });
}
