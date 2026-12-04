"use client";

import { useState } from "react";
import ModelScene, { type ViewKey } from "@/components/ModelScene";
import { GLASS_CARD, GLASS_PILL, STATUS_PILL } from "@/components/glass";

type StatusColor = "green" | "yellow" | "red";

interface HealthPanelData {
  summary: {
    title: string;
    description: string;
    score: number; // 0-100, drives the ring fill, letter grade, and color
  };
  metrics: {
    title: string;
    value: string;
    unit: string;
    status: string;
    statusColor: StatusColor;
  }[];
}

const healthDataByView: Record<ViewKey, HealthPanelData> = {
  reset: {
    summary: {
      title: "Overall Health",
      description:
        "Your overall health is in great condition. Your current health indicators are within healthy ranges, suggesting good physical well-being, balanced body function, and strong overall wellness.",
      score: 90,
    },
    metrics: [
      { title: "Biological Age", value: "27.5", unit: "years", status: "Optimal", statusColor: "green" },
      { title: "Resting Heart Rate", value: "62", unit: "bpm", status: "Optimal", statusColor: "green" },
      { title: "Blood Pressure", value: "118/76", unit: "mmHg", status: "Optimal", statusColor: "green" },
      { title: "Heart Rate Variability", value: "58", unit: "ms", status: "Normal", statusColor: "yellow" },
      { title: "Blood Oxygen", value: "98", unit: "%", status: "Optimal", statusColor: "green" },
      { title: "Cardio Fitness", value: "46.2", unit: "VO₂ max", status: "Optimal", statusColor: "green" },
    ],
  },
  heart: {
    summary: {
      title: "Heart Health",
      description:
        "Your heart is in great condition. Your current cardiovascular indicators are within healthy ranges, suggesting strong heart function and good overall cardiovascular fitness.",
      score: 93,
    },
    metrics: [
      { title: "Biological Age", value: "27.5", unit: "years", status: "Optimal", statusColor: "green" },
      { title: "Resting Heart Rate", value: "62", unit: "bpm", status: "Optimal", statusColor: "green" },
      { title: "Blood Pressure", value: "118/76", unit: "mmHg", status: "Optimal", statusColor: "green" },
      { title: "Heart Rate Variability", value: "58", unit: "ms", status: "Normal", statusColor: "yellow" },
      { title: "Blood Oxygen", value: "98", unit: "%", status: "Optimal", statusColor: "green" },
      { title: "Cardio Fitness", value: "46.2", unit: "VO₂ max", status: "Optimal", statusColor: "green" },
    ],
  },
  head2: {
    summary: {
      title: "Head & Brain Health",
      description:
        "Your neurological indicators look healthy overall. Sleep quality and focus metrics are strong, with mild signs of screen-time strain worth keeping an eye on.",
      score: 78,
    },
    metrics: [
      { title: "Cognitive Score", value: "92", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Sleep Quality", value: "84", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Stress Level", value: "38", unit: "/100", status: "Normal", statusColor: "yellow" },
      { title: "Eye Strain", value: "Moderate", unit: "", status: "Watch", statusColor: "yellow" },
      { title: "Headache Frequency", value: "1", unit: "/week", status: "Normal", statusColor: "green" },
      { title: "Focus Duration", value: "48", unit: "min avg", status: "Optimal", statusColor: "green" },
    ],
  },
  // arms: {
  //   summary: {
  //     title: "Arms & Grip Health",
  //     description:
  //       "Upper-body strength and mobility are within a healthy range. Grip strength is slightly below your baseline, likely tied to recent activity levels.",
  //     score: 66,
  //   },
  //   metrics: [
  //     { title: "Grip Strength", value: "38", unit: "kg", status: "Normal", statusColor: "yellow" },
  //     { title: "Range of Motion", value: "96", unit: "%", status: "Optimal", statusColor: "green" },
  //     { title: "Muscle Mass", value: "6.4", unit: "kg", status: "Optimal", statusColor: "green" },
  //     { title: "Joint Inflammation", value: "Low", unit: "", status: "Optimal", statusColor: "green" },
  //     { title: "Recovery Time", value: "18", unit: "hrs", status: "Normal", statusColor: "green" },
  //     { title: "Tremor Index", value: "0.2", unit: "Hz", status: "Optimal", statusColor: "green" },
  //   ],
  // },
  kidney: {
    summary: {
      title: "Kidney Health",
      description:
        "Kidney function markers are within normal limits. Hydration levels are slightly low, which can affect filtration efficiency over time.",
      score: 64,
    },
    metrics: [
      { title: "GFR (Filtration Rate)", value: "98", unit: "mL/min", status: "Optimal", statusColor: "green" },
      { title: "Creatinine", value: "0.9", unit: "mg/dL", status: "Optimal", statusColor: "green" },
      { title: "Hydration Level", value: "62", unit: "%", status: "Normal", statusColor: "yellow" },
      { title: "Sodium Balance", value: "140", unit: "mmol/L", status: "Optimal", statusColor: "green" },
      { title: "Urine Protein", value: "Trace", unit: "", status: "Normal", statusColor: "yellow" },
      { title: "Blood Urea Nitrogen", value: "14", unit: "mg/dL", status: "Optimal", statusColor: "green" },
    ],
  },
  thyroid: {
    summary: {
      title: "Thyroid Health",
      description:
        "Thyroid hormone levels are balanced and within a healthy range, supporting normal metabolism and energy regulation.",
      score: 91,
    },
    metrics: [
      { title: "TSH", value: "2.1", unit: "mIU/L", status: "Optimal", statusColor: "green" },
      { title: "Free T4", value: "1.3", unit: "ng/dL", status: "Optimal", statusColor: "green" },
      { title: "Free T3", value: "3.2", unit: "pg/mL", status: "Optimal", statusColor: "green" },
      { title: "Metabolic Rate", value: "1,650", unit: "kcal/day", status: "Normal", statusColor: "green" },
      { title: "Energy Level", value: "78", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Neck Swelling", value: "None", unit: "", status: "Optimal", statusColor: "green" },
    ],
  },
  liver: {
    summary: {
      title: "Liver Health",
      description:
        "Liver enzyme levels are mostly normal. One marker is slightly elevated, which can be linked to diet or recent alcohol intake — worth monitoring.",
      score: 33,
    },
    metrics: [
      { title: "ALT", value: "32", unit: "U/L", status: "Normal", statusColor: "yellow" },
      { title: "AST", value: "28", unit: "U/L", status: "Optimal", statusColor: "green" },
      { title: "Bilirubin", value: "0.8", unit: "mg/dL", status: "Optimal", statusColor: "green" },
      { title: "Albumin", value: "4.4", unit: "g/dL", status: "Optimal", statusColor: "green" },
      { title: "Fat Content", value: "Low", unit: "", status: "Optimal", statusColor: "green" },
      { title: "Detox Efficiency", value: "89", unit: "%", status: "Optimal", statusColor: "green" },
    ],
  },
  lungs: {
    summary: {
      title: "Lung Health",
      description:
        "Respiratory function is strong, with lung capacity and oxygen exchange both in a healthy range. Minor seasonal irritation noted.",
      score: 88,
    },
    metrics: [
      { title: "Lung Capacity", value: "5.1", unit: "L", status: "Optimal", statusColor: "green" },
      { title: "Respiratory Rate", value: "14", unit: "bpm", status: "Optimal", statusColor: "green" },
      { title: "Oxygen Saturation", value: "97", unit: "%", status: "Optimal", statusColor: "green" },
      { title: "Airway Irritation", value: "Mild", unit: "", status: "Normal", statusColor: "yellow" },
      { title: "FEV1", value: "92", unit: "%", status: "Optimal", statusColor: "green" },
      { title: "Cough Frequency", value: "Rare", unit: "", status: "Optimal", statusColor: "green" },
    ],
  },

//   thighs: {
//   summary: {
//     title: "Thigh Health",
//     description:
//       "Lower-body strength, mobility, and muscle balance are within a healthy range. Overall thigh function supports good movement, stability, and physical performance.",
//     score: 82,
//   },
//   metrics: [
//     { title: "Muscle Strength", value: "86", unit: "/100", status: "Optimal", statusColor: "green" },
//     { title: "Muscle Mass", value: "14.8", unit: "kg", status: "Optimal", statusColor: "green" },
//     { title: "Flexibility", value: "91", unit: "%", status: "Optimal", statusColor: "green" },
//     { title: "Left-Right Balance", value: "96", unit: "%", status: "Optimal", statusColor: "green" },
//     { title: "Joint Stability", value: "88", unit: "/100", status: "Optimal", statusColor: "green" },
//     { title: "Recovery Time", value: "20", unit: "hrs", status: "Normal", statusColor: "green" },
//   ],
// },

// genitals: {
//   summary: {
//     title: "Reproductive Health",
//     description:
//       "Reproductive health indicators are within a healthy range. Current measurements suggest normal function with no significant concerns across the available markers.",
//     score: 87,
//   },
//   metrics: [
//     { title: "Hormonal Balance", value: "91", unit: "/100", status: "Optimal", statusColor: "green" },
//     { title: "Circulation", value: "88", unit: "/100", status: "Optimal", statusColor: "green" },
//     { title: "Testosterone", value: "620", unit: "ng/dL", status: "Optimal", statusColor: "green" },
//     { title: "Fertility Index", value: "84", unit: "/100", status: "Normal", statusColor: "yellow" },
//     { title: "Pelvic Health", value: "93", unit: "/100", status: "Optimal", statusColor: "green" },
//     { title: "Inflammation", value: "Low", unit: "", status: "Optimal", statusColor: "green" },
//   ],
// },

// calves: {
//   summary: {
//     title: "Calf Health",
//     description:
//       "Calf strength, circulation, and mobility are within a healthy range. Muscle condition and lower-leg function indicate good support for walking, balance, and physical activity.",
//     score: 85,
//   },
//   metrics: [
//     { title: "Muscle Strength", value: "89", unit: "/100", status: "Optimal", statusColor: "green" },
//     { title: "Muscle Mass", value: "5.8", unit: "kg", status: "Optimal", statusColor: "green" },
//     { title: "Circulation", value: "94", unit: "/100", status: "Optimal", statusColor: "green" },
//     { title: "Flexibility", value: "87", unit: "%", status: "Normal", statusColor: "yellow" },
//     { title: "Left-Right Balance", value: "97", unit: "%", status: "Optimal", statusColor: "green" },
//     { title: "Recovery Time", value: "16", unit: "hrs", status: "Optimal", statusColor: "green" },
//   ],
// },

  eyes: {
    summary: {
      title: "Eye Health",
      description:
        "Vision and eye health indicators are within a healthy range. Mild screen-related strain is the only thing worth keeping an eye on.",
      score: 81,
    },
    metrics: [
      { title: "Visual Acuity", value: "20/20", unit: "", status: "Optimal", statusColor: "green" },
      { title: "Eye Pressure", value: "15", unit: "mmHg", status: "Optimal", statusColor: "green" },
      { title: "Screen Strain", value: "Mild", unit: "", status: "Normal", statusColor: "yellow" },
      { title: "Tear Film", value: "11", unit: "sec", status: "Optimal", statusColor: "green" },
      { title: "Night Vision", value: "88", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Blink Rate", value: "14", unit: "/min", status: "Normal", statusColor: "yellow" },
    ],
  },
  oral: {
    summary: {
      title: "GI & Oral Health",
      description:
        "Digestive and oral health markers look good overall. Fibre intake is a little under target, which can affect gut regularity.",
      score: 74,
    },
    metrics: [
      { title: "Gut Microbiome", value: "82", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Fibre Intake", value: "21", unit: "g/day", status: "Normal", statusColor: "yellow" },
      { title: "Oral Hygiene", value: "90", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Acid Reflux", value: "Rare", unit: "", status: "Optimal", statusColor: "green" },
      { title: "Digestion Time", value: "32", unit: "hrs", status: "Optimal", statusColor: "green" },
      { title: "Gum Health", value: "86", unit: "/100", status: "Optimal", statusColor: "green" },
    ],
  },
  blood: {
    summary: {
      title: "Blood Health",
      description:
        "Blood markers are within healthy ranges. Iron stores are on the lower side of normal and worth re-checking at the next panel.",
      score: 79,
    },
    metrics: [
      { title: "Hemoglobin", value: "13.8", unit: "g/dL", status: "Optimal", statusColor: "green" },
      { title: "Ferritin", value: "38", unit: "ng/mL", status: "Normal", statusColor: "yellow" },
      { title: "White Cell Count", value: "6.1", unit: "K/uL", status: "Optimal", statusColor: "green" },
      { title: "Platelets", value: "248", unit: "K/uL", status: "Optimal", statusColor: "green" },
      { title: "LDL Cholesterol", value: "96", unit: "mg/dL", status: "Optimal", statusColor: "green" },
      { title: "Fasting Glucose", value: "88", unit: "mg/dL", status: "Optimal", statusColor: "green" },
    ],
  },
  pancreas: {
    summary: {
      title: "Pancreas Health",
      description:
        "Pancreatic function and blood sugar regulation are within healthy limits, with stable insulin response after meals.",
      score: 83,
    },
    metrics: [
      { title: "HbA1c", value: "5.2", unit: "%", status: "Optimal", statusColor: "green" },
      { title: "Fasting Insulin", value: "6.4", unit: "uIU/mL", status: "Optimal", statusColor: "green" },
      { title: "Insulin Sensitivity", value: "84", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Lipase", value: "32", unit: "U/L", status: "Optimal", statusColor: "green" },
      { title: "Amylase", value: "64", unit: "U/L", status: "Optimal", statusColor: "green" },
      { title: "Post-meal Glucose", value: "128", unit: "mg/dL", status: "Normal", statusColor: "yellow" },
    ],
  },
  genitals: {
    summary: {
      title: "Reproductive Health",
      description:
        "Reproductive health indicators are within a healthy range, with balanced hormone levels and no signs of inflammation.",
      score: 87,
    },
    metrics: [
      { title: "Hormonal Balance", value: "91", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Circulation", value: "88", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Fertility Index", value: "84", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Pelvic Health", value: "93", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Cycle Regularity", value: "89", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Inflammation", value: "Low", unit: "", status: "Optimal", statusColor: "green" },
    ],
  },
  bones: {
    summary: {
      title: "Bone & Muscle Health",
      description:
        "Bone density and muscle mass are within a healthy range. Vitamin D is slightly low, which matters for long-term bone strength.",
      score: 72,
    },
    metrics: [
      { title: "Bone Density", value: "1.1", unit: "T-score", status: "Optimal", statusColor: "green" },
      { title: "Muscle Mass", value: "27.4", unit: "kg", status: "Optimal", statusColor: "green" },
      { title: "Vitamin D", value: "28", unit: "ng/mL", status: "Normal", statusColor: "yellow" },
      { title: "Calcium", value: "9.4", unit: "mg/dL", status: "Optimal", statusColor: "green" },
      { title: "Grip Strength", value: "38", unit: "kg", status: "Normal", statusColor: "yellow" },
      { title: "Joint Mobility", value: "86", unit: "/100", status: "Optimal", statusColor: "green" },
    ],
  },
  mental: {
    summary: {
      title: "Mental Health",
      description:
        "Mood, stress and sleep indicators are in a healthy range overall. Stress has been slightly elevated on workdays and is worth watching.",
      score: 76,
    },
    metrics: [
      { title: "Mood Score", value: "82", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Stress Level", value: "41", unit: "/100", status: "Normal", statusColor: "yellow" },
      { title: "Sleep Quality", value: "84", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Anxiety Index", value: "Low", unit: "", status: "Optimal", statusColor: "green" },
      { title: "Focus Duration", value: "46", unit: "min avg", status: "Optimal", statusColor: "green" },
      { title: "Recovery Balance", value: "68", unit: "/100", status: "Normal", statusColor: "yellow" },
    ],
  },
  ent: {
    summary: {
      title: "Ear, Nose & Throat",
      description:
        "Hearing, nasal airflow and throat health are in good shape. Mild seasonal congestion shows up in the nasal readings and is worth keeping an eye on.",
      score: 82,
    },
    metrics: [
      { title: "Hearing Threshold", value: "15", unit: "dB HL", status: "Optimal", statusColor: "green" },
      { title: "Speech Recognition", value: "96", unit: "%", status: "Optimal", statusColor: "green" },
      { title: "Nasal Airflow", value: "72", unit: "%", status: "Normal", statusColor: "yellow" },
      { title: "Sinus Inflammation", value: "Low", unit: "", status: "Optimal", statusColor: "green" },
      { title: "Tympanic Pressure", value: "-20", unit: "daPa", status: "Optimal", statusColor: "green" },
      { title: "Throat Irritation", value: "Mild", unit: "", status: "Normal", statusColor: "yellow" },
    ],
  },
  skin: {
    summary: {
      title: "Skin Health",
      description:
        "Skin hydration, elasticity and barrier function are within healthy ranges. UV exposure has been a little high lately, so sun protection is worth prioritising.",
      score: 78,
    },
    metrics: [
      { title: "Hydration", value: "58", unit: "%", status: "Optimal", statusColor: "green" },
      { title: "Elasticity", value: "81", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Barrier Function", value: "12", unit: "g/m²/h", status: "Optimal", statusColor: "green" },
      { title: "UV Exposure", value: "6.2", unit: "index avg", status: "Normal", statusColor: "yellow" },
      { title: "Sebum Level", value: "Balanced", unit: "", status: "Optimal", statusColor: "green" },
      { title: "Pigmentation Evenness", value: "74", unit: "/100", status: "Normal", statusColor: "yellow" },
    ],
  },
  pns: {
    summary: {
      title: "Peripheral Nervous System",
      description:
        "Nerve signalling to the limbs is healthy, with good reflexes and sensation. Vitamin B12 is on the lower side of normal and worth re-checking.",
      score: 84,
    },
    metrics: [
      { title: "Nerve Conduction", value: "54", unit: "m/s", status: "Optimal", statusColor: "green" },
      { title: "Reflex Response", value: "Normal", unit: "", status: "Optimal", statusColor: "green" },
      { title: "Vibration Sense", value: "7", unit: "/8", status: "Optimal", statusColor: "green" },
      { title: "Grip Strength", value: "34", unit: "kg", status: "Optimal", statusColor: "green" },
      { title: "Vitamin B12", value: "310", unit: "pg/mL", status: "Normal", statusColor: "yellow" },
      { title: "Touch Sensitivity", value: "96", unit: "%", status: "Optimal", statusColor: "green" },
    ],
  },
  ans: {
    summary: {
      title: "Autonomic Nervous System",
      description:
        "The balance between your rest and stress responses is healthy overall. Recovery after exertion is a little slow, which often tracks with sleep and stress load.",
      score: 77,
    },
    metrics: [
      { title: "Heart Rate Variability", value: "58", unit: "ms", status: "Normal", statusColor: "yellow" },
      { title: "Resting Heart Rate", value: "62", unit: "bpm", status: "Optimal", statusColor: "green" },
      { title: "Heart Rate Recovery", value: "19", unit: "bpm / min", status: "Normal", statusColor: "yellow" },
      { title: "Standing BP Change", value: "-6", unit: "mmHg", status: "Optimal", statusColor: "green" },
      { title: "Respiratory Rate", value: "14", unit: "breaths/min", status: "Optimal", statusColor: "green" },
      { title: "Stress Balance", value: "71", unit: "/100", status: "Optimal", statusColor: "green" },
    ],
  },
  digestive: {
    summary: {
      title: "Digestive Tract",
      description:
        "Digestion and nutrient absorption are working well. Gut bacteria diversity is slightly under target, which more fibre and fermented foods usually improve.",
      score: 81,
    },
    metrics: [
      { title: "Gut Microbiome Diversity", value: "3.4", unit: "Shannon", status: "Normal", statusColor: "yellow" },
      { title: "Transit Time", value: "28", unit: "hours", status: "Optimal", statusColor: "green" },
      { title: "Calprotectin", value: "32", unit: "µg/g", status: "Optimal", statusColor: "green" },
      { title: "Daily Fibre", value: "22", unit: "g", status: "Normal", statusColor: "yellow" },
      { title: "Stomach Acid", value: "1.8", unit: "pH", status: "Optimal", statusColor: "green" },
      { title: "Nutrient Absorption", value: "92", unit: "%", status: "Optimal", statusColor: "green" },
    ],
  },
  immunity: {
    summary: {
      title: "Immune System",
      description:
        "Your immune markers are strong, with healthy white cell counts and low inflammation. Vitamin D is slightly below the ideal range.",
      score: 86,
    },
    metrics: [
      { title: "White Cell Count", value: "6.1", unit: "K/uL", status: "Optimal", statusColor: "green" },
      { title: "Lymphocytes", value: "2.1", unit: "K/uL", status: "Optimal", statusColor: "green" },
      { title: "C-Reactive Protein", value: "0.6", unit: "mg/L", status: "Optimal", statusColor: "green" },
      { title: "Immunoglobulin G", value: "1150", unit: "mg/dL", status: "Optimal", statusColor: "green" },
      { title: "Vitamin D", value: "28", unit: "ng/mL", status: "Normal", statusColor: "yellow" },
      { title: "Neutrophil / Lymphocyte", value: "1.7", unit: "ratio", status: "Optimal", statusColor: "green" },
    ],
  },
  feet: {
    summary: {
      title: "Feet Health",
      description:
        "Lower-leg strength, circulation and balance are within a healthy range. Ankle mobility is slightly limited on one side.",
      score: 80,
    },
    metrics: [
      { title: "Calf Strength", value: "88", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Circulation", value: "92", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Ankle Mobility", value: "74", unit: "%", status: "Normal", statusColor: "yellow" },
      { title: "Arch Support", value: "85", unit: "/100", status: "Optimal", statusColor: "green" },
      { title: "Left-Right Balance", value: "96", unit: "%", status: "Optimal", statusColor: "green" },
      { title: "Daily Steps", value: "8,400", unit: "steps", status: "Normal", statusColor: "yellow" },
    ],
  },
};

// Ring geometry -- matches the existing viewBox="0 0 60 60" circle at r=27.
const RING_RADIUS = 27;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// Segmented ring config -- change SEGMENT_COUNT to 5 or 6 as needed.
const SEGMENT_COUNT = 6;
const SEGMENT_GAP = 4; // px of gap between segments, along the circumference
const SEGMENT_LENGTH =
  (RING_CIRCUMFERENCE - SEGMENT_COUNT * SEGMENT_GAP) / SEGMENT_COUNT;
const TRACK_COLOR = "#e5e7eb";

// Turns a 0-100 score into a letter grade.
function getGradeLetter(score: number): string {
  if (score >= 85) return "S";
  if (score >= 70) return "A";
  if (score >= 55) return "B";
  if (score >= 40) return "C";
  if (score >= 25) return "D";
  if (score >= 10) return "E";
  return "F";
}

// Turns a 0-100 score into the same green/yellow/red bucket used by the
// metric rows below, so the badge stays on its own independent thresholds.
function getScoreColor(score: number): StatusColor {
  if (score >= 85) return "green";
  if (score >= 70) return "yellow";
  return "red";
}

const SCORE_HEX: Record<StatusColor, string> = {
  green: "#24bd89",
  yellow: "#eab308",
  red: "#ef4444",
};

// Letter grade -> how many of the SEGMENT_COUNT ring slots get colored in,
// and which color they're colored. This is the single source of truth for
// the ring: S = all 6 segments green, A = 5 segments green, B = 4 segments
// yellow, C = 3 segments yellow, D = 2 segments red, E = 1 segment red,
// F = 0 segments (nothing colored) with the center letter shown in red.
const GRADE_RING_CONFIG: Record<string, { segments: number; color: StatusColor }> = {
  S: { segments: 6, color: "green" },
  A: { segments: 5, color: "green" },
  B: { segments: 4, color: "yellow" },
  C: { segments: 3, color: "yellow" },
  D: { segments: 2, color: "red" },
  E: { segments: 1, color: "red" },
  F: { segments: 0, color: "red" },
};

// What the badge next to the title says for each color.
const BADGE_LABELS: Record<StatusColor, string> = {
  green: "Optimal",
  yellow: "Normal",
  red: "Needs Attention",
};

// The soft blobs of light behind the glass cards. (The glass itself --
// cards and pills -- is set up in components/glass.ts.) For each one:
//   place -- where it sits in the panel and how big it is (Tailwind
//            classes; the lg: ones are for desktop).
//   color -- its color: red, green, blue, then its strength (0 =
//            invisible, higher = stronger). Light pastel tones, kept
//            faint so the panel stays calm.
// They stay clear of the side that touches the model (the left side on
// desktop, the top on phones), so no edge shows where the two meet.
const BACKGROUND_ORBS: { place: string; color: string }[] = [
  {
    // Soft blue, top right.
    place:
      "top-[2%] -right-[30%] h-[420px] w-[420px] lg:-top-[12%] lg:-right-[8%] lg:h-[740px] lg:w-[740px]",
    color: "rgba(96, 150, 255, 0.15)",
  },
  {
    // Soft mint, middle left.
    place:
      "top-[38%] left-[2%] h-[480px] w-[480px] lg:top-[30%] lg:left-[4%] lg:h-[620px] lg:w-[620px]",
    color: "rgba(60, 205, 175, 0.15)",
  },
  {
    // Soft lilac, bottom right.
    place:
      "-bottom-[6%] -right-[20%] h-[440px] w-[440px] lg:-bottom-[18%] lg:right-[4%] lg:h-[600px] lg:w-[600px]",
    color: "rgba(150, 130, 250, 0.15)",
  },
];

// Every body part's score, keyed the same way as healthDataByView, handed
// down to ModelScene so its sidebar buttons can each draw their own grade
// ring. Derived from healthDataByView so there's only one place the actual
// score numbers live.
const scoresByView = Object.fromEntries(
  (Object.keys(healthDataByView) as ViewKey[]).map((key) => [
    key,
    healthDataByView[key].summary.score,
  ])
) as Record<ViewKey, number>;

export default function Home() {
  const [view, setView] = useState<ViewKey>("reset");
  const healthData = healthDataByView[view];

  const score = healthData.summary.score;
  const scoreColor = getScoreColor(score);
  const gradeLetter = getGradeLetter(score);
  const badge = STATUS_PILL[scoreColor];

  // The grade letter drives both how many segments are colored in and what
  // color they use -- not the independent scoreColor badge thresholds.
  const gradeConfig = GRADE_RING_CONFIG[gradeLetter];
  const filledSegments = gradeConfig.segments;
  const gradeHex = SCORE_HEX[gradeConfig.color];

  return (
    <main className="relative flex flex-col xl:flex-row bg-[#f9f9f9]">
 
      <div className="h-10 w-fit   absolute z-999 top-0 left-0 mx-5 mt-5">
        <h1 className=" font-semibold text-xl md:text-2xl sm:text-3xl text-black ">Patient One</h1>

      </div>
      <ModelScene view={view} onViewChange={setView} scores={scoresByView} />
      <div className="relative isolate w-full py-8 px-4 sm:py-12 sm:px-8 lg:py-20 lg:px-20 flex-col flex items-start justify-center">
        {/* The soft light behind the cards (see BACKGROUND_ORBS). */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
        >
          {BACKGROUND_ORBS.map((orb) => (
            <div
              key={orb.place}
              className={`absolute rounded-full ${orb.place}`}
              style={{
                // Strongest in the middle, fading to nothing at its rim.
                background: `radial-gradient(closest-side, ${orb.color} 0%, color-mix(in srgb, ${orb.color} 55%, transparent) 40%, color-mix(in srgb, ${orb.color} 16%, transparent) 72%, transparent 100%)`,
              }}
            />
          ))}
        </div>

        <div className={`flex flex-col  justify-start mb-7 px-4 py-3 rounded-2xl w-full ${GLASS_CARD}`}>
          <div className="flex w-full justify-between items-center py-1 mb-3">
          <h2 className="text-start text-xl sm:text-2xl text-black  font-medium">
            {healthData.summary.title}
          </h2>

          <span className={` ${badge.pill}  py-1 text-sm font-medium`}>
            <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
            {BADGE_LABELS[scoreColor]}
          </span>
          </div>

          <div className="flex justify-center  items-center mb-5">
            <div className="relative w-20 h-20 flex justify-center items-center">
  <svg
    className="absolute inset-0 w-full h-full -rotate-90"
    viewBox="0 0 60 60"
  >
    {Array.from({ length: SEGMENT_COUNT }).map((_, i) => {
      const isFilled = i < filledSegments;
      return (
        <circle
          key={i}
          cx="30"
          cy="30"
          r={RING_RADIUS}
          fill="none"
          stroke={isFilled ? gradeHex : TRACK_COLOR}
          strokeWidth="3"
          strokeDasharray={`${SEGMENT_LENGTH} ${RING_CIRCUMFERENCE - SEGMENT_LENGTH}`}
          strokeDashoffset={-(i * (SEGMENT_LENGTH + SEGMENT_GAP))}
          strokeLinecap="round"
        />
      );
    })}
  </svg>

  <h2 className="text-2xl font-medium" style={{ color: gradeHex }}>
    {gradeLetter}
  </h2>
</div>
          </div>


          <p className="text-start text-md text-black/40">
            {healthData.summary.description}
          </p>
        </div>

        <div className="grid grid-cols-2 w-full px-2 justify-between">
          <div>
            <p className="text-md text-black/40">Name</p>
          </div>
          <div>
            <p className="text-md text-black/40">Status</p>
          </div>
        </div>

        <div className=" w-full  mt-2 gap-3 justify-between">
          {healthData.metrics.map((metric) => {
            const styles = STATUS_PILL[metric.statusColor];

            return (
              <div key={metric.title} className={`grid grid-cols-2 mb-2 px-4 py-2.5 rounded-xl ${GLASS_CARD}`}>
                <div className="text-black font-medium">
                  <h3>{metric.title}</h3>

                  
                </div>

                <div className="flex flex-col items-start gap-1">
                  <span className={`inline-flex w-fit items-center gap-1.5   ${styles.pill} px-2.5 py-0.5 text-sm`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${styles.dot}`} />
                    {metric.status}
                  </span>
                  <div className="flex items-end gap-2">
                  <span className="text-black font-medium">{metric.value}</span>
                  <span className="text-black/40">{metric.unit}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </main>
  );
}