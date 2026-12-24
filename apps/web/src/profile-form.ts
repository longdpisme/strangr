/**
 * The profile form as data: what the inputs hold, and the search it gives
 * once checked (docs/spec-profile.md, docs/decision-0005).
 */
import { isAge, type Profile } from "@strangr/server/protocol";
import type { Search } from "./profile.ts";
import { text } from "./vi.ts";

/** Numbers stay text while typed, so that a half-typed value is kept. */
export interface ProfileForm {
  profile: Profile;
  age: string;
  ageMin: string;
  ageMax: string;
  anyLanguage: boolean;
}

export type FormResult =
  | { ok: true; search: Search }
  | { ok: false; ageError: boolean; rangeError: boolean };

export function toForm({ profile, prefs }: Search): ProfileForm {
  return {
    profile,
    age: profile.age?.toString() ?? "",
    ageMin: String(prefs.ageMin),
    ageMax: String(prefs.ageMax),
    anyLanguage: prefs.anyLanguage,
  };
}

export function readForm(form: ProfileForm): FormResult {
  const age = form.age.trim() === "" ? undefined : Number(form.age);
  const ageMin = Number(form.ageMin);
  const ageMax = Number(form.ageMax);
  const ageError = age !== undefined && !isAge(age);
  const rangeError = !isAge(ageMin) || !isAge(ageMax) || ageMin > ageMax;
  if (ageError || rangeError) return { ok: false, ageError, rangeError };
  const { age: _old, ...rest } = form.profile;
  return {
    ok: true,
    search: {
      profile: {
        ...rest,
        nickname: rest.nickname.trim() || text.chat.stranger,
        slogan: rest.slogan.trim(),
        ...(age !== undefined && { age }),
      },
      prefs: { ageMin, ageMax, anyLanguage: form.anyLanguage },
    },
  };
}

/** Adds or removes `item`, keeping at most `max`. */
export function toggle<T>(list: readonly T[], item: T, max: number): T[] {
  if (list.includes(item)) return list.filter((other) => other !== item);
  return list.length < max ? [...list, item] : [...list];
}
