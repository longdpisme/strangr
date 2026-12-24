/**
 * The profile form as data: what the inputs hold, and the search it gives
 * once checked (docs/spec-profile.md, docs/decision-0005).
 */
import { isAge, type Prefs, type Profile } from "@strangr/server/protocol";
import type { Search } from "./profile.ts";
import { text } from "./vi.ts";

/** The age stays text while typed, so that a half-typed value is kept. */
export interface ProfileForm {
  profile: Profile;
  age: string;
  prefs: Prefs;
}

export type FormResult =
  { ok: true; search: Search } | { ok: false; ageError: true };

export function toForm({ profile, prefs }: Search): ProfileForm {
  return { profile, age: profile.age?.toString() ?? "", prefs };
}

export function readForm(form: ProfileForm): FormResult {
  const age = form.age.trim() === "" ? undefined : Number(form.age);
  if (age !== undefined && !isAge(age)) return { ok: false, ageError: true };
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
      prefs: form.prefs,
    },
  };
}

/** Adds or removes `item`, keeping at most `max`. */
export function toggle<T>(list: readonly T[], item: T, max: number): T[] {
  if (list.includes(item)) return list.filter((other) => other !== item);
  return list.length < max ? [...list, item] : [...list];
}
