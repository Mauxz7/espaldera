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
import { workoutIconName } from "../lib/workouts.js";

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

export function WorkoutIcon({ workout, size = 16, className = "", ...props }) {
  const name = workoutIconName(workout);
  const Icon = WORKOUT_ICON_MAP[name] || Activity;
  return <Icon size={size} className={className} aria-hidden="true" {...props} />;
}
