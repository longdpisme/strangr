import {
  ANYONE,
  type MemoryMatchmaker,
  type Seeker,
} from "../src/matchmaker.ts";
import type { Prefs, Profile } from "../src/protocol.ts";
import { sides } from "../src/room.ts";

export const profile: Profile = {
  nickname: "Mèo",
  slogan: "Thích nghe nhạc đêm",
  avatar: "cat",
  age: 24,
  languages: ["vi"],
  topics: ["music", "movies"],
};

export const prefs: Prefs = {
  ageMin: 20,
  ageMax: 30,
  anyLanguage: false,
  meet: "any",
};

/** Short forms for matchmaker tests; `get` gives the one in use. */
export function matchmakerHelpers(get: () => MemoryMatchmaker) {
  return {
    find(id: string, seeker: Seeker = ANYONE): void {
      get().find({ id, ipHash: `ip-${id}` }, seeker);
    },
    state(id: string): string {
      return get().state(id).kind;
    },
    partner(id: string): string | undefined {
      const current = get().state(id);
      if (current.kind !== "chatting") return undefined;
      return sides(current.room, id)?.partner.id;
    },
  };
}
