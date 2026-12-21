import {
  Footprints,
  Volleyball,
  Dribbble,
  Target,
  Trophy,
  Shield,
  Swords,
  Sword,
  Compass,
  Bike,
  Mountain,
  Waves,
  Sailboat,
  Activity,
  TrendingUp,
  Zap,
  Music,
  Snowflake,
  Wind,
  Dumbbell,
  Flame,
  PersonStanding,
  StretchHorizontal,
} from "lucide-react";
import { workoutIconName, resolveWorkoutKind } from "../lib/workouts.js";

export const WORKOUT_ICON_MAP = {
  Footprints,
  Volleyball,
  Dribbble,
  Target,
  Trophy,
  Shield,
  Swords,
  Sword,
  Compass,
  Bike,
  Mountain,
  Waves,
  Sailboat,
  Activity,
  TrendingUp,
  Zap,
  Music,
  Snowflake,
  Wind,
  Dumbbell,
  Flame,
  PersonStanding,
  StretchHorizontal,
};

const KIND_TONES = {
  run: { token: "run", textCls: "text-run", badgeCls: "bg-run/16 text-run", color: "var(--run)" },
  strength: { token: "str", textCls: "text-str", badgeCls: "bg-str/16 text-str", color: "var(--str)" },
  bike: { token: "bike", textCls: "text-bike", badgeCls: "bg-bike/16 text-bike", color: "var(--bike)" },
  other: { token: "other", textCls: "text-other", badgeCls: "bg-other/16 text-other", color: "var(--other)" },
};

export function workoutKindTone(workout) {
  const kind = resolveWorkoutKind(workout);
  return KIND_TONES[kind] || KIND_TONES.other;
}

export function WorkoutIcon({ workout, size = 16, className = "", ...props }) {
  const name = workoutIconName(workout);
  const Icon = WORKOUT_ICON_MAP[name] || Activity;
  return <Icon size={size} className={className} aria-hidden="true" {...props} />;
}
