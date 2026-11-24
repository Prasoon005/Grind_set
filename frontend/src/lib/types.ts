export type UserSettings = {
  theme: "dark" | "light" | "system";
  motion: boolean;
  sound: boolean;
  volume: number;
  daily_goal: number;
  music_on_focus: boolean;
};

export type User = {
  id: string;
  email: string;
  username: string;
  display_name: string | null;
  is_verified: boolean;
  totp_enabled: boolean;
  settings: UserSettings;
  xp: number;
  level: number;
  current_streak: number;
  longest_streak: number;
  streak_freezes: number;
  created_at: string;
};

export type Message = { message: string };
