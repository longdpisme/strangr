import {
  AVATARS,
  LANGUAGES,
  type Language,
  MAX_AGE,
  MAX_NICKNAME_LENGTH,
  MAX_SLOGAN_LENGTH,
  MIN_AGE,
  TOPICS,
  type Topic,
} from "@strangr/server/protocol";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Checkbox } from "@/components/ui/checkbox.tsx";
import { Input } from "@/components/ui/input.tsx";
import { cn } from "@/lib/utils.ts";
import { AVATAR_EMOJI, type Search } from "../profile.ts";
import { text } from "../vi.ts";

const MAX_TOPICS = 5;

export function ProfileScreen({
  initial,
  onSave,
}: {
  initial: Search;
  onSave: (search: Search) => void;
}) {
  const [profile, setProfile] = useState(initial.profile);
  const [anyLanguage, setAnyLanguage] = useState(initial.prefs.anyLanguage);
  const [age, setAge] = useState(initial.profile.age?.toString() ?? "");
  const [ageMin, setAgeMin] = useState(String(initial.prefs.ageMin));
  const [ageMax, setAgeMax] = useState(String(initial.prefs.ageMax));
  const [showErrors, setShowErrors] = useState(false);

  const ageValue = age.trim() === "" ? undefined : Number(age);
  const ageValid = ageValue === undefined || isAge(ageValue);
  const rangeValid =
    isAge(Number(ageMin)) &&
    isAge(Number(ageMax)) &&
    Number(ageMin) <= Number(ageMax);

  function toggle<T>(list: T[], item: T, max: number): T[] {
    if (list.includes(item)) return list.filter((other) => other !== item);
    return list.length < max ? [...list, item] : list;
  }

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!ageValid || !rangeValid) {
      setShowErrors(true);
      return;
    }
    const { age: _old, ...rest } = profile;
    onSave({
      profile: {
        ...rest,
        nickname: profile.nickname.trim() || text.chat.stranger,
        slogan: profile.slogan.trim(),
        ...(ageValue !== undefined && { age: ageValue }),
      },
      prefs: { ageMin: Number(ageMin), ageMax: Number(ageMax), anyLanguage },
    });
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
              onClick={() => setProfile({ ...profile, avatar })}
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
          onChange={(event) =>
            setProfile({ ...profile, nickname: event.target.value })
          }
        />
      </Field>

      <Field label={text.profile.slogan} htmlFor="slogan">
        <Input
          id="slogan"
          className="h-11"
          maxLength={MAX_SLOGAN_LENGTH}
          placeholder={text.profile.sloganPlaceholder}
          value={profile.slogan}
          onChange={(event) =>
            setProfile({ ...profile, slogan: event.target.value })
          }
        />
      </Field>

      <Field
        label={text.profile.age}
        htmlFor="age"
        error={showErrors && !ageValid ? text.profile.ageError : undefined}
      >
        <Input
          id="age"
          className="h-11 w-28"
          type="number"
          inputMode="numeric"
          min={MIN_AGE}
          max={MAX_AGE}
          placeholder={text.profile.agePlaceholder}
          aria-invalid={showErrors && !ageValid}
          value={age}
          onChange={(event) => setAge(event.target.value)}
        />
      </Field>

      <Field label={text.profile.languages}>
        <Chips
          items={LANGUAGES}
          selected={profile.languages}
          label={(language: Language) => text.languages[language]}
          onToggle={(language) => {
            const languages = toggle(profile.languages, language, 3);
            // Someone always speaks at least one language.
            if (languages.length > 0) setProfile({ ...profile, languages });
          }}
        />
      </Field>

      <Field label={text.profile.topics}>
        <Chips
          items={TOPICS}
          selected={profile.topics}
          label={(topic: Topic) => text.topics[topic]}
          onToggle={(topic) =>
            setProfile({
              ...profile,
              topics: toggle(profile.topics, topic, MAX_TOPICS),
            })
          }
        />
      </Field>

      <Field
        label={text.profile.meet}
        error={showErrors && !rangeValid ? text.profile.rangeError : undefined}
      >
        <div className="flex items-center gap-2">
          <Input
            aria-label={text.profile.meet}
            className="h-11 w-20"
            type="number"
            inputMode="numeric"
            min={MIN_AGE}
            max={MAX_AGE}
            value={ageMin}
            onChange={(event) => setAgeMin(event.target.value)}
          />
          <span>{text.profile.to}</span>
          <Input
            aria-label={text.profile.to}
            className="h-11 w-20"
            type="number"
            inputMode="numeric"
            min={MIN_AGE}
            max={MAX_AGE}
            value={ageMax}
            onChange={(event) => setAgeMax(event.target.value)}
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
          checked={anyLanguage}
          onCheckedChange={(checked) => setAnyLanguage(checked === true)}
        />
        {text.profile.anyLanguage}
      </label>

      <Button type="submit" className="h-12 w-full shrink-0 text-base">
        {text.profile.save}
      </Button>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string | undefined;
  children: ReactNode;
}) {
  const Label = htmlFor ? "label" : "p";
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </Label>
      {children}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function Chips<T extends string>({
  items,
  selected,
  label,
  onToggle,
}: {
  items: readonly T[];
  selected: T[];
  label: (item: T) => string;
  onToggle: (item: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <Button
          key={item}
          type="button"
          size="sm"
          variant={selected.includes(item) ? "default" : "outline"}
          aria-pressed={selected.includes(item)}
          className="h-9 rounded-full"
          onClick={() => onToggle(item)}
        >
          {label(item)}
        </Button>
      ))}
    </div>
  );
}

function isAge(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_AGE && value <= MAX_AGE;
}
