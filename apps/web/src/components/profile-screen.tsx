import {
  AVATARS,
  LANGUAGES,
  type Language,
  MAX_AGE,
  MAX_LANGUAGES,
  MAX_NICKNAME_LENGTH,
  MAX_SLOGAN_LENGTH,
  MAX_TOPICS,
  MIN_AGE,
  type Profile,
  TOPICS,
  type Topic,
} from "@strangr/server/protocol";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Checkbox } from "@/components/ui/checkbox.tsx";
import { Input } from "@/components/ui/input.tsx";
import { cn } from "@/lib/utils.ts";
import { AVATAR_EMOJI, type Search } from "../profile.ts";
import { readForm, toForm, toggle } from "../profile-form.ts";
import { text } from "../vi.ts";
import { Chips, Field } from "./form-parts.tsx";

export function ProfileScreen({
  initial,
  onSave,
}: {
  initial: Search;
  onSave: (search: Search) => void;
}) {
  const [form, setForm] = useState(() => toForm(initial));
  const [errors, setErrors] = useState({ ageError: false, rangeError: false });
  const { profile } = form;

  function setProfile(change: Partial<Profile>): void {
    setForm({ ...form, profile: { ...profile, ...change } });
  }

  function submit(event: FormEvent): void {
    event.preventDefault();
    const result = readForm(form);
    if (result.ok) onSave(result.search);
    else setErrors(result);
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
        error={errors.ageError ? text.profile.ageError : undefined}
      >
        <Input
          id="age"
          className="h-11 w-28"
          type="number"
          inputMode="numeric"
          min={MIN_AGE}
          max={MAX_AGE}
          placeholder={text.profile.agePlaceholder}
          aria-invalid={errors.ageError}
          value={form.age}
          onChange={(event) => setForm({ ...form, age: event.target.value })}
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

      <Field
        label={text.profile.meet}
        error={errors.rangeError ? text.profile.rangeError : undefined}
      >
        <div className="flex items-center gap-2">
          <Input
            aria-label={text.profile.meet}
            className="h-11 w-20"
            type="number"
            inputMode="numeric"
            min={MIN_AGE}
            max={MAX_AGE}
            value={form.ageMin}
            onChange={(event) =>
              setForm({ ...form, ageMin: event.target.value })
            }
          />
          <span>{text.profile.to}</span>
          <Input
            aria-label={text.profile.to}
            className="h-11 w-20"
            type="number"
            inputMode="numeric"
            min={MIN_AGE}
            max={MAX_AGE}
            value={form.ageMax}
            onChange={(event) =>
              setForm({ ...form, ageMax: event.target.value })
            }
          />
        </div>
      </Field>

      <label
        htmlFor="any-language"
        className="flex min-h-11 cursor-pointer items-center gap-3"
      >
        <Checkbox
          id="any-language"
          className="size-5"
          checked={form.anyLanguage}
          onCheckedChange={(checked) =>
            setForm({ ...form, anyLanguage: checked === true })
          }
        />
        {text.profile.anyLanguage}
      </label>

      <Button type="submit" className="h-12 w-full shrink-0 text-base">
        {text.profile.save}
      </Button>
    </form>
  );
}
