import { expect, test } from "vitest";
import { defaultSearch } from "../src/profile.ts";
import { readForm, toForm, toggle } from "../src/profile-form.ts";

const form = toForm(defaultSearch());

test("turns a filled form into a search, trimming the text", () => {
  const result = readForm({
    ...form,
    profile: { ...form.profile, nickname: "  Mèo ", slogan: " hi " },
    age: "24",
    ageMin: "20",
    ageMax: "30",
  });
  expect(result).toEqual({
    ok: true,
    search: {
      profile: { ...form.profile, nickname: "Mèo", slogan: "hi", age: 24 },
      prefs: { ageMin: 20, ageMax: 30, anyLanguage: false },
    },
  });
});

test("leaves the age out when it is empty, and names a blank nickname", () => {
  const result = readForm({
    ...form,
    profile: { ...form.profile, nickname: " ", age: 30 },
    age: "",
  });
  if (!result.ok) throw new Error("expected a search");
  expect(result.search.profile.age).toBeUndefined();
  expect(result.search.profile.nickname).toBe(defaultSearch().profile.nickname);
});

test("reports a wrong age and a wrong range apart", () => {
  expect(readForm({ ...form, age: "17" })).toEqual({
    ok: false,
    ageError: true,
    rangeError: false,
  });
  expect(readForm({ ...form, ageMin: "40", ageMax: "30" })).toEqual({
    ok: false,
    ageError: false,
    rangeError: true,
  });
});

test("toggle adds up to the limit and removes", () => {
  expect(toggle(["a"], "b", 2)).toEqual(["a", "b"]);
  expect(toggle(["a", "b"], "c", 2)).toEqual(["a", "b"]);
  expect(toggle(["a", "b"], "a", 2)).toEqual(["b"]);
});
