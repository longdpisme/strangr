import { MEET, type Meet } from "@strangr/server/protocol";
import { Menu } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Checkbox } from "@/components/ui/checkbox.tsx";
import type { Notice } from "../chat-core.ts";
import { text } from "../vi.ts";
import { Choice } from "./form-parts.tsx";
import { TwoCircles } from "./two-circles.tsx";

const AGE_KEY = "strangr.ageConfirmed";

export function StartScreen({
  notice,
  meet,
  onMeet,
  onFind,
  onEditProfile,
  onOpenSaved,
}: {
  notice: Notice | null;
  meet: Meet;
  onMeet: (meet: Meet) => void;
  onFind: () => void;
  onEditProfile: () => void;
  onOpenSaved: () => void;
}) {
  const [adult, setAdult] = useState(
    () => localStorage.getItem(AGE_KEY) === "true",
  );

  function confirmAge(checked: boolean): void {
    setAdult(checked);
    localStorage.setItem(AGE_KEY, String(checked));
  }

  return (
    <div className="flex flex-1 flex-col overflow-y-auto p-6">
      <div className="flex items-center justify-between">
        <p className="font-semibold">strangr</p>
        <div className="flex">
          <Button variant="ghost" onClick={onEditProfile}>
            {text.start.profile}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={text.start.saved}
            onClick={onOpenSaved}
          >
            <Menu className="size-5" />
          </Button>
        </div>
      </div>
      <div className="my-auto flex flex-col gap-6 py-8">
        <TwoCircles />
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">
            {text.start.title}
          </h1>
          <p className="text-muted-foreground">{text.start.intro}</p>
        </div>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm marker:text-stranger-mark">
          {text.start.rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-3">
        {notice && (
          <p role="status" className="rounded-md bg-secondary p-3 text-sm">
            {text.start.notice[notice]}
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">{text.start.meet}</p>
          <Choice
            name={text.start.meet}
            items={MEET}
            value={meet}
            label={(item) => text.meet[item]}
            onChange={onMeet}
          />
        </div>
        <label
          htmlFor="age"
          className="flex min-h-11 cursor-pointer items-center gap-3"
        >
          <Checkbox
            id="age"
            className="size-5"
            checked={adult}
            onCheckedChange={(checked) => confirmAge(checked === true)}
          />
          {text.start.age}
        </label>
        <Button
          className="h-12 w-full text-base"
          disabled={!adult}
          onClick={onFind}
        >
          {text.start.find}
        </Button>
      </div>
    </div>
  );
}
