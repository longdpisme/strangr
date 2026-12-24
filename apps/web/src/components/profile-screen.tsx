import {
  AVATARS,
  GENDERS,
  type Gender,
  LANGUAGES,
  type Language,
  MAX_AGE,
  MAX_LANGUAGES,
  MAX_NICKNAME_LENGTH,
  MAX_SLOGAN_LENGTH,
  MAX_TOPICS,
  MEET,
  MIN_AGE,
  type Prefs,
  type Profile,
  TOPICS,
  type Topic,
} from "@strangr/server/protocol";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Checkbox } from "@/components/ui/checkbox.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Slider } from "@/components/ui/slider.tsx";
import { cn } from "@/lib/utils.ts";
import { AVATAR_EMOJI, type Search } from "../profile.ts";
import { readForm, toForm, toggle } from "../profile-form.ts";
import { text } from "../vi.ts";
import { Chips, Choice, Field, Section } from "./form-parts.tsx";

const GENDER_CHOICES = [...GENDERS, "none"] as const;

export function ProfileScreen({
  initial,
  onSave,
}: {
  initial: Search;
  onSave: (search: Search) => void;
}) {
  const [form, setForm] = useState(() => toForm(initial));
  const [ageError, setAgeError] = useState(false);
  const { profile, prefs } = form;

  function setProfile(change: Partial<Profile>): void {
    setForm({ ...form, profile: { ...profile, ...change } });
  }

  function setPrefs(change: Partial<Prefs>): void {
    setForm({ ...form, prefs: { ...prefs, ...change } });
  }

  function setGender(gender: Gender | "none"): void {
    const { gender: _old, ...rest } = profile;
    setForm({
      ...form,
      profile: gender === "none" ? rest : { ...rest, gender },
    });
  }

  function submit(event: FormEvent): void {
    event.preventDefault();
    const result = readForm(form);
    if (result.ok) onSave(result.search);
    else setAgeError(true);
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-1 flex-col gap-6 overflow-y-auto p-6"
      noValidate
    >
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {text.profile.title}
        </h1>
        <p className="text-sm text-muted-foreground">{text.profile.intro}</p>
      </div>

      <Section title={text.profile.about}>
        <Field label={text.profile.avatar}>
          <div className="grid grid-cols-8 gap-1">
            {AVATARS.map((avatar) => (
              <button
                key={avatar}
                type="button"
                aria-label={avatar}
                aria-pressed={profile.avatar === avatar}
                onClick={() => setProfile({ avatar })}
                className={cn(
                  "flex aspect-square items-center justify-center rounded-md text-2xl",
                  profile.avatar === avatar
                    ? "bg-primary/15 ring-2 ring-primary"
                    : "hover:bg-secondary",
                )}
              >
                {AVATAR_EMOJI[avatar]}
              </button>
            ))}
          </div>
        </Field>

        <Field label={text.profile.nickname} htmlFor="nickname">
          <Input
            id="nickname"
            className="h-11"
            maxLength={MAX_NICKNAME_LENGTH}
            value={profile.nickname}
            onChange={(event) => setProfile({ nickname: event.target.value })}
          />
        </Field>

        <Field label={text.profile.slogan} htmlFor="slogan">
          <Input
            id="slogan"
            className="h-11"
            maxLength={MAX_SLOGAN_LENGTH}
            placeholder={text.profile.sloganPlaceholder}
            value={profile.slogan}
            onChange={(event) => setProfile({ slogan: event.target.value })}
          />
        </Field>

        <Field
          label={text.profile.age}
          htmlFor="age"
          error={ageError ? text.profile.ageError : undefined}
        >
          <Input
            id="age"
            className="h-11 w-48"
            type="number"
            inputMode="numeric"
            min={MIN_AGE}
            max={MAX_AGE}
            placeholder={text.profile.agePlaceholder}
            aria-invalid={ageError}
            value={form.age}
            onChange={(event) => setForm({ ...form, age: event.target.value })}
          />
        </Field>

        <Field label={text.profile.gender}>
          <Choice
            name={text.profile.gender}
            items={GENDER_CHOICES}
            value={profile.gender ?? "none"}
            label={(gender) => text.profile.genders[gender]}
            onChange={setGender}
          />
        </Field>

        <Field label={text.profile.languages}>
          <Chips
            items={LANGUAGES}
            selected={profile.languages}
            label={(language: Language) => text.languages[language]}
            onToggle={(language) => {
              const languages = toggle(
                profile.languages,
                language,
                MAX_LANGUAGES,
              );
              // Someone always speaks at least one language.
              if (languages.length > 0) setProfile({ languages });
            }}
          />
        </Field>

        <Field label={text.profile.topics}>
          <Chips
            items={TOPICS}
            selected={profile.topics}
            label={(topic: Topic) => text.topics[topic]}
            onToggle={(topic) =>
              setProfile({ topics: toggle(profile.topics, topic, MAX_TOPICS) })
            }
          />
        </Field>
      </Section>

      <Section title={text.profile.wants}>
        <Field label={text.profile.meetGender}>
          <Choice
            name={text.profile.wants}
            items={MEET}
            value={prefs.meet}
            label={(meet) => text.meet[meet]}
            onChange={(meet) => setPrefs({ meet })}
          />
        </Field>

        <Field label={text.profile.ageRange(prefs.ageMin, prefs.ageMax)}>
          <Slider
            className="py-3"
            min={MIN_AGE}
            max={MAX_AGE}
            minStepsBetweenThumbs={0}
            value={[prefs.ageMin, prefs.ageMax]}
            thumbLabels={[text.profile.ageMin, text.profile.ageMax]}
            onValueChange={([ageMin = MIN_AGE, ageMax = MAX_AGE]) =>
              setPrefs({ ageMin, ageMax })
            }
          />
        </Field>

        <label
          htmlFor="any-language"
          className="flex min-h-11 cursor-pointer items-center gap-3"
        >
          <Checkbox
            id="any-language"
            className="size-5"
            checked={prefs.anyLanguage}
            onCheckedChange={(checked) =>
              setPrefs({ anyLanguage: checked === true })
            }
          />
          {text.profile.anyLanguage}
        </label>
      </Section>

      <Button type="submit" className="h-12 w-full shrink-0 text-base">
        {text.profile.save}
      </Button>
    </form>
  );
}
